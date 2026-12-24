plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Set your public HTTPS Kora address when you build:
//   gradle assembleRelease -PkoraStartUrl="https://your-kora.example"
val koraStartUrl = (project.findProperty("koraStartUrl") as String?)?.trim().orEmpty()
val resolvedStartUrl = if (koraStartUrl.isNotEmpty()) koraStartUrl else "https://kora.example"

android {
    namespace = "app.kora.mobile"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.kora.mobile"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "KORA_START_URL", "\"${resolvedStartUrl.replace("\"", "\\\"")}\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        val keystorePath = System.getenv("KORA_KEYSTORE_FILE")
        if (!keystorePath.isNullOrBlank()) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("KORA_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KORA_KEY_ALIAS")
                keyPassword = System.getenv("KORA_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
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
