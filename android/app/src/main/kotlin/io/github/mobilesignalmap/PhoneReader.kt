package io.github.mobilesignalmap

import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.READ_PHONE_STATE
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.SystemClock
import android.provider.Settings.Global
import android.telecom.TelecomManager
import android.telephony.AccessNetworkConstants
import android.telephony.CellIdentityNr
import android.telephony.CellInfo
import android.telephony.CellInfoLte
import android.telephony.CellInfoNr
import android.telephony.CellSignalStrength
import android.telephony.CellSignalStrengthLte
import android.telephony.CellSignalStrengthNr
import android.telephony.NetworkRegistrationInfo
import android.telephony.ServiceState
import android.telephony.SubscriptionManager
import android.telephony.TelephonyCallback
import android.telephony.TelephonyDisplayInfo
import android.telephony.TelephonyManager
import android.telephony.TelephonyManager.CellInfoCallback
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** An active SIM. id is a small number that Android gives it on this phone; it is not the number of the SIM card. */
data class Sim(val id: Int, val slot: Int, val name: String)

/** Asks Android what the SIMs have now, and puts the answers into the plain values that decide() works with. */
@SuppressLint("MissingPermission") // each call is behind mayReadPhone or mayLocate, which lint cannot follow
class PhoneReader(private val context: Context, private val networks: Networks) {
    private val telephony = context.getSystemService(TelephonyManager::class.java)
    private val listeners = HashMap<Int, TelephonyCallback>() // Android itself does not keep them
    private val shows5g = HashMap<Int, Boolean>()

    private fun may(permission: String) = context.checkSelfPermission(permission) == PERMISSION_GRANTED
    val mayReadPhone get() = may(READ_PHONE_STATE)
    val mayLocate get() = may(ACCESS_FINE_LOCATION)

    /** SIMs that are in the phone and switched on. */
    fun sims(): List<Sim> {
        if (!mayReadPhone) return emptyList()
        val active = context.getSystemService(SubscriptionManager::class.java).activeSubscriptionInfoList ?: return emptyList()
        return active.map { sim ->
            // Not SubscriptionInfo.carrierName: that becomes "No service" when there is none.
            val brand = telephony.createForSubscriptionId(sim.subscriptionId).simOperatorName.orEmpty()
            val network = networks.ofCode("${sim.mccString}${sim.mncString}")?.name
            val name = when {
                network == null || brand.contains(network, ignoreCase = true) -> brand.ifEmpty { "SIM ${sim.simSlotIndex + 1}" }
                brand.isEmpty() -> network
                else -> "$network ($brand)"
            }
            Sim(sim.subscriptionId, sim.simSlotIndex, name)
        }
    }

    /**
     * What Android shows beside the bars, such as 5G, it tells only to a listener: at once, and again after every change. So
     * this listens for each of these SIMs, and stops for all others. Android 11 has only an older kind of listener. We could
     * not try that one, so there we do not ask.
     */
    fun listen(sims: List<Sim>, executor: Executor) {
        if (Build.VERSION.SDK_INT < 31) return
        val ids = sims.map { it.id }.toSet()
        for (id in listeners.keys - ids) {
            telephony.createForSubscriptionId(id).unregisterTelephonyCallback(listeners.remove(id)!!)
            shows5g.remove(id)
        }
        for (id in ids - listeners.keys) {
            val listener = object : TelephonyCallback(), TelephonyCallback.DisplayInfoListener {
                override fun onDisplayInfoChanged(info: TelephonyDisplayInfo) {
                    shows5g[id] = info.overrideNetworkType == TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_NSA ||
                        info.overrideNetworkType == TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_ADVANCED
                }
            }
            telephony.createForSubscriptionId(id).registerTelephonyCallback(executor, listener)
            listeners[id] = listener
        }
    }

    /**
     * Asks the radio of this SIM for its cells, then hands over everything together. getAllCellInfo() would give old
     * cells of all SIMs in one list.
     */
    fun read(sim: Sim, executor: Executor, done: (Phone) -> Unit) {
        val own = telephony.createForSubscriptionId(sim.id)
        fun answer(cells: List<CellInfo>) = done(phone(own, cells, shows5g[sim.id] == true))
        if (!mayReadPhone || !mayLocate) return answer(emptyList())
        own.requestCellInfoUpdate(
            executor,
            object : CellInfoCallback() {
                override fun onCellInfo(cells: List<CellInfo>) = answer(cells)

                override fun onError(code: Int, detail: Throwable?) = answer(emptyList())
            },
        )
    }

    /** The same without new cells, for a quick look. */
    fun glance(sim: Sim): Phone = phone(telephony.createForSubscriptionId(sim.id), emptyList(), shows5g = false)

    /** The position now, or null when there is no exact one within half a minute. Do not call this on the main thread. */
    fun whereAmI(): Location? {
        val locations = context.getSystemService(LocationManager::class.java)
        val fused = if (Build.VERSION.SDK_INT >= 31) LocationManager.FUSED_PROVIDER else null
        val provider = listOfNotNull(fused, LocationManager.GPS_PROVIDER).find { locations.isProviderEnabled(it) }
        val answer = CompletableFuture<Location?>()
        locations.getCurrentLocation(provider ?: return null, null, Runnable::run) { answer.complete(it) }
        val here = try { answer.get(40, TimeUnit.SECONDS) } catch (_: TimeoutException) { null }
        return here?.takeIf { it.hasAccuracy() && it.accuracy <= MAX_FIX_ERROR_M }
    }

    private fun phone(own: TelephonyManager, cells: List<CellInfo>, shows5g: Boolean): Phone {
        val state = if (mayReadPhone && mayLocate) own.serviceState else null
        return Phone(
            airplane = Global.getInt(context.contentResolver, Global.AIRPLANE_MODE_ON, 0) == 1,
            mayReadPhone = mayReadPhone,
            mayLocate = mayLocate,
            locationOn = context.getSystemService(LocationManager::class.java).isLocationEnabled,
            simReady = own.simState == TelephonyManager.SIM_STATE_READY,
            home = plmn(own.simOperator),
            radioOn = state?.state != ServiceState.STATE_POWER_OFF, // the only thing getState() is good for here
            byHand = state?.isManualSelection == true,
            callOnOtherSim = mayReadPhone && context.getSystemService(TelecomManager::class.java).isInManagedCall && sims().size > 1,
            rows = state?.networkRegistrationInfoList.orEmpty().map { row(it, state!!) },
            cells = cells.filter { it.isRegistered }.mapNotNull(::cell) + strengths(own) + cells.filter(::isAdded5g).mapNotNull(::cell),
            heard = cells.mapNotNull(::cell),
            shows5g = shows5g,
        )
    }

    private fun row(info: NetworkRegistrationInfo, state: ServiceState): Row {
        @Suppress("DEPRECATION")
        val registered = if (Build.VERSION.SDK_INT >= 34) info.isNetworkRegistered else info.isRegistered
        return Row(
            cellular = info.transportType == AccessNetworkConstants.TRANSPORT_TYPE_WWAN,
            data = info.domain and NetworkRegistrationInfo.DOMAIN_PS != 0,
            registered = registered,
            code = plmn(info.registeredPlmn) ?: if (registered) plmn(state.operatorNumeric) else null,
            tech = techOf(info.accessNetworkTechnology),
            emergency = NetworkRegistrationInfo.SERVICE_TYPE_EMERGENCY in info.availableServices,
            satellite = Build.VERSION.SDK_INT >= 35 && info.isNonTerrestrialNetwork,
            refused = Build.VERSION.SDK_INT >= 35 && info.rejectCause != 0,
        )
    }

    /** 5G on top of 4G: the SIM is registered on the 4G cell, and connected to this one too. */
    private fun isAdded5g(info: CellInfo) = info is CellInfoNr && info.cellConnectionStatus == CellInfo.CONNECTION_SECONDARY_SERVING

    private fun cell(info: CellInfo): Cell? {
        val (mcc, mnc) = when (info) {
            is CellInfoLte -> info.cellIdentity.mccString to info.cellIdentity.mncString
            is CellInfoNr -> (info.cellIdentity as CellIdentityNr).let { it.mccString to it.mncString }
            else -> return null // 2G and 3G count without a number
        }
        return cell(info.cellSignalStrength, info.timestampMillis, plmn("$mcc$mnc"))
    }

    /** Android's own last numbers for this SIM. They stand in when the radio gives no new cells. */
    private fun strengths(own: TelephonyManager): List<Cell> =
        own.signalStrength?.let { now -> now.cellSignalStrengths.mapNotNull { cell(it, now.timestampMillis, null) } }.orEmpty()

    private fun cell(strength: CellSignalStrength, measuredAt: Long, code: String?): Cell? {
        val ageMs = SystemClock.elapsedRealtime() - measuredAt
        return when (strength) {
            is CellSignalStrengthLte -> Cell("4g", strength.rsrp, ageMs, code)
            is CellSignalStrengthNr -> Cell("5g", strength.ssRsrp, ageMs, code)
            else -> null
        }
    }
}

/** Android's network types. Wi-Fi (IWLAN) and unknown ones give null. */
@Suppress("DEPRECATION") // old networks, still in the list Android gives us
private fun techOf(type: Int): String? = when (type) {
    TelephonyManager.NETWORK_TYPE_GSM, TelephonyManager.NETWORK_TYPE_GPRS, TelephonyManager.NETWORK_TYPE_EDGE,
    TelephonyManager.NETWORK_TYPE_CDMA, TelephonyManager.NETWORK_TYPE_1xRTT, TelephonyManager.NETWORK_TYPE_IDEN,
    -> "2g"

    TelephonyManager.NETWORK_TYPE_UMTS, TelephonyManager.NETWORK_TYPE_HSDPA, TelephonyManager.NETWORK_TYPE_HSUPA,
    TelephonyManager.NETWORK_TYPE_HSPA, TelephonyManager.NETWORK_TYPE_HSPAP, TelephonyManager.NETWORK_TYPE_TD_SCDMA,
    TelephonyManager.NETWORK_TYPE_EVDO_0, TelephonyManager.NETWORK_TYPE_EVDO_A, TelephonyManager.NETWORK_TYPE_EVDO_B,
    TelephonyManager.NETWORK_TYPE_EHRPD,
    -> "3g"

    TelephonyManager.NETWORK_TYPE_LTE -> "4g"
    TelephonyManager.NETWORK_TYPE_NR -> "5g"
    else -> null
}
