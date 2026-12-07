plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    // Kotlin/Java package namespace stays stable; applicationId is what Android uses for install identity.
    namespace = "online.havkar.app"
    compileSdk = 36

    defaultConfig {
        // EXPERIMENTAL Phase-1 only — deliberately NOT online.havkar.app so sideload
        // cannot overwrite / share data with the Production Play package.
        applicationId = "online.havkar.app.phase1"
        minSdk = 24
        targetSdk = 36
        // Install-unblock rebuild: separate id + dedicated experimental signing.
        versionCode = 7
        versionName = "1.0.7-phase1-exp"
    }

    signingConfigs {
        // Production Play upload signing — env-only; never used for Phase-1 APK.
        create("release") {
            val storeFilePath = System.getenv("HAVKAR_UPLOAD_STORE_FILE")
            val storePasswordValue = System.getenv("HAVKAR_UPLOAD_STORE_PASSWORD")
            val keyAliasValue = System.getenv("HAVKAR_UPLOAD_KEY_ALIAS")
            val keyPasswordValue = System.getenv("HAVKAR_UPLOAD_KEY_PASSWORD")

            if (
                !storeFilePath.isNullOrBlank() &&
                !storePasswordValue.isNullOrBlank() &&
                !keyAliasValue.isNullOrBlank() &&
                !keyPasswordValue.isNullOrBlank()
            ) {
                storeFile = file(storeFilePath)
                storePassword = storePasswordValue
                keyAlias = keyAliasValue
                keyPassword = keyPasswordValue
            }
        }

        // Dedicated Phase-1 experimental keystore (NOT the Android debug key, NOT Play upload).
        // Credentials come from env or gitignored android/keystore/phase1-exp.properties.
        // The .jks itself is gitignored and must never be a production secret.
        create("phase1Exp") {
            val propsFile = rootProject.file("keystore/phase1-exp.properties")
            val props = mutableMapOf<String, String>()
            if (propsFile.exists()) {
                propsFile.readLines()
                    .map { it.trim() }
                    .filter { it.isNotEmpty() && !it.startsWith("#") && it.contains("=") }
                    .forEach { line ->
                        val idx = line.indexOf('=')
                        props[line.substring(0, idx).trim()] = line.substring(idx + 1).trim()
                    }
            }
            fun prop(env: String, key: String): String? =
                System.getenv(env)?.takeIf { it.isNotBlank() } ?: props[key]?.takeIf { it.isNotBlank() }

            val storeFilePath = prop("HAVKAR_PHASE1_STORE_FILE", "storeFile")
            val storePasswordValue = prop("HAVKAR_PHASE1_STORE_PASSWORD", "storePassword")
            val keyAliasValue = prop("HAVKAR_PHASE1_KEY_ALIAS", "keyAlias")
            val keyPasswordValue = prop("HAVKAR_PHASE1_KEY_PASSWORD", "keyPassword")

            if (
                !storeFilePath.isNullOrBlank() &&
                !storePasswordValue.isNullOrBlank() &&
                !keyAliasValue.isNullOrBlank() &&
                !keyPasswordValue.isNullOrBlank()
            ) {
                storeFile = rootProject.file(storeFilePath)
                storePassword = storePasswordValue
                keyAlias = keyAliasValue
                keyPassword = keyPasswordValue
            }
        }
    }

    buildTypes {
        release {
            // Explicit Play release posture — never ship a debuggable AAB.
            isDebuggable = false
            isMinifyEnabled = false
            isShrinkResources = false
            val releaseSigning = signingConfigs.findByName("release")
            if (
                releaseSigning != null &&
                releaseSigning.storeFile != null
            ) {
                signingConfig = releaseSigning
            }
        }
        debug {
            isDebuggable = true
        }
        // Non-debuggable sideload build signed with phase1Exp (unknown-dev warning may remain).
        create("phase1") {
            initWith(getByName("release"))
            isDebuggable = false
            isMinifyEnabled = false
            isShrinkResources = false
            matchingFallbacks += listOf("release")
            val phase1Signing = signingConfigs.findByName("phase1Exp")
            if (phase1Signing != null && phase1Signing.storeFile != null) {
                signingConfig = phase1Signing
            }
        }
    }

    // Fail early when assembling the experimental APK without its dedicated keystore.
    // Do not fall back to the Android debug key or production upload secrets.
    afterEvaluate {
        tasks.matching { it.name == "assemblePhase1" || it.name == "packagePhase1" }.configureEach {
            doFirst {
                val cfg = signingConfigs.getByName("phase1Exp")
                val store = cfg.storeFile
                if (store == null || !store.exists()) {
                    throw GradleException(
                        "phase1Exp keystore missing. Create android/keystore/phase1-exp.jks " +
                            "and android/keystore/phase1-exp.properties (gitignored), or set " +
                            "HAVKAR_PHASE1_STORE_* env vars. Do NOT use production upload keystore."
                    )
                }
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    testImplementation("junit:junit:4.13.2")
}
