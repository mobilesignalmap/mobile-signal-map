import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Shared with the website. If it's empty, users can enter a URL in the app.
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

    // The libraries include 80 languages, but the app is English only.
    androidResources.localeFilters += "en"

    // Uses the same country files as the server and the website. The app reads every .json file here and crashes on one without a list of networks
    // in this format, so the world networks, home internet providers and published 5G are left out.
    sourceSets["main"].assets.directories += "../../networks"
    androidResources.ignoreAssetsPatterns += listOf("world*", "home", "5g")

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    // Leaves out a list of the libraries that only Google can read.
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }

    lint {
        warningsAsErrors = true
        // New versions released elsewhere shouldn't break this build. Newer AndroidX and Android 17 need compileSdk 37.
        disable += listOf("GradleDependency", "OldTargetApi")
    }
}

// The tests also read these files. Without this, Gradle would reuse old results when only they change.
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
