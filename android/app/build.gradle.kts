import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// The address of the website stands in one place for the whole project. Without one, the owner of the phone can type it.
val website = ((JsonSlurper().parse(file("../../site/config.json")) as Map<*, *>)["website"] as String)
    .trimEnd('/').let { if (it.isEmpty()) "" else "$it/" }

android {
    namespace = "io.github.mobilesignalmap"
    compileSdk = 36
    buildToolsVersion = "36.1.0"

    defaultConfig {
        applicationId = "io.github.mobilesignalmap"
        minSdk = 30
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "WEBSITE", "\"$website\"")
    }

    buildFeatures {
        buildConfig = true
        compose = true
    }

    // The libraries bring words in 80 languages. The app speaks English.
    androidResources.localeFilters += "en"

    // The country files are the same ones the server and the website use. The app reads every .json that it finds, and stops at one without a list of networks like
    // theirs. So the networks of the rest of the world stay out, and so do the home internet companies and what networks say about 5G.
    sourceSets["main"].assets.directories += "../../networks"
    androidResources.ignoreAssetsPatterns += listOf("world*", "home", "5g")

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    // A list of the libraries that only Google can read. Nobody else has a use for it.
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }

    lint {
        warningsAsErrors = true
        // A new version somewhere else should not break this build. Newer AndroidX and Android 17 need compileSdk 37.
        disable += listOf("GradleDependency", "OldTargetApi")
    }
}

// The tests read these too. Gradle has to know, or it takes the last result when only one of them changed.
tasks.withType<Test>().configureEach {
    inputs.files("../../spec/vectors.json", "../../networks/ph.json").withPathSensitivity(PathSensitivity.NONE)
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.06.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.10.0")
    implementation("androidx.work:work-runtime:2.12.0")
    implementation("com.uber:h3-android:4.6.0")

    testImplementation("com.uber:h3:4.6.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20261213")

    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
}
