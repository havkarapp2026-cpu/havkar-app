plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    // Kotlin/Java package namespace stays stable; applicationId is install identity.
    namespace = "online.havkar.app"
    compileSdk = 36

    defaultConfig {
        // EXPERIMENTAL Phase-2 only — deliberately NOT online.havkar.app
        // so sideload cannot overwrite Production Play data.
        applicationId = "online.havkar.app.phase2"
        minSdk = 26
        targetSdk = 36
        versionCode = 8
        versionName = "1.0.8-phase2-exp"
        // FCM client stays off until Owner provides google-services.json (never fabricate).
        buildConfigField(
            "boolean",
            "FCM_CLIENT_ENABLED",
            if (file("google-services.json").exists()) "true" else "false"
        )
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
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

        // Dedicated experimental keystore (NOT Android debug, NOT Play upload).
        create("phase2Exp") {
            val propsFile = rootProject.file("keystore/phase2-exp.properties")
            val legacyProps = rootProject.file("keystore/phase1-exp.properties")
            val props = mutableMapOf<String, String>()
            val useFile = when {
                propsFile.exists() -> propsFile
                legacyProps.exists() -> legacyProps
                else -> null
            }
            if (useFile != null) {
                useFile.readLines()
                    .map { it.trim() }
                    .filter { it.isNotEmpty() && !it.startsWith("#") && it.contains("=") }
                    .forEach { line ->
                        val idx = line.indexOf('=')
                        props[line.substring(0, idx).trim()] = line.substring(idx + 1).trim()
                    }
            }
            fun prop(env: String, key: String): String? =
                System.getenv(env)?.takeIf { it.isNotBlank() } ?: props[key]?.takeIf { it.isNotBlank() }

            val storeFilePath = prop("HAVKAR_PHASE2_STORE_FILE", "storeFile")
                ?: prop("HAVKAR_PHASE1_STORE_FILE", "storeFile")
            val storePasswordValue = prop("HAVKAR_PHASE2_STORE_PASSWORD", "storePassword")
                ?: prop("HAVKAR_PHASE1_STORE_PASSWORD", "storePassword")
            val keyAliasValue = prop("HAVKAR_PHASE2_KEY_ALIAS", "keyAlias")
                ?: prop("HAVKAR_PHASE1_KEY_ALIAS", "keyAlias")
            val keyPasswordValue = prop("HAVKAR_PHASE2_KEY_PASSWORD", "keyPassword")
                ?: prop("HAVKAR_PHASE1_KEY_PASSWORD", "keyPassword")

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
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        create("phase2") {
            initWith(getByName("release"))
            isDebuggable = false
            isMinifyEnabled = false
            isShrinkResources = false
            matchingFallbacks += listOf("release")
            val phase2Signing = signingConfigs.findByName("phase2Exp")
            if (phase2Signing != null && phase2Signing.storeFile != null) {
                signingConfig = phase2Signing
            }
        }
    }

    afterEvaluate {
        tasks.matching { it.name == "assemblePhase2" || it.name == "packagePhase2" }.configureEach {
            doFirst {
                val cfg = signingConfigs.getByName("phase2Exp")
                val store = cfg.storeFile
                if (store == null || !store.exists()) {
                    throw GradleException(
                        "phase2Exp keystore missing. Create android/keystore/phase2-exp.jks " +
                            "and android/keystore/phase2-exp.properties (gitignored), or set " +
                            "HAVKAR_PHASE2_STORE_* env vars. Do NOT use production upload keystore."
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
