plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.compose.compiler)
}

android {
    namespace = "io.github.boulea7.mememuseum"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.boulea7.mememuseum"
        // Vibe Lab cloud rule: minSdk <= 35. 32 is the team-verified floor for
        // PICO Spatial SDK 6.3.x (same BOM used by the cloud-proven sibling apps).
        minSdk = 32
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"

        ndk { abiFilters.add("arm64-v8a") }
        androidResources { noCompress += listOf(".bundle", ".glb", ".ktx", ".usdz") }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            // Vibe Lab signs every release APK with the platform key in the cloud.
            // By default (CI / cloud / plain `./gradlew assembleRelease`) NO signing
            // config is attached, so AGP emits app-release-unsigned.apk and the build
            // never needs a keystore or any secret.
            //
            // Local headset testing only:
            //   ./gradlew assembleRelease -Pvibelab.localDebugSigning=true
            // This signs the release variant with the auto-generated Android debug
            // keystore (signingConfigs.debug), producing app-release.apk that can be
            // `adb install`-ed on a headset. The flag defaults OFF and is never set
            // by .github/workflows/ci.yml or the Vibe Lab cloud build.
            if ((project.findProperty("vibelab.localDebugSigning") as? String)?.toBoolean() == true) {
                signingConfig = signingConfigs.getByName("debug")
            }
        }
    }

    // Keep native arm64-v8a .so libraries uncompressed and 16 KB ELF page-aligned
    // (Android 16 / PICO Space Pro / Vibe Lab starter checker enforces p_align >= 0x4000).
    packaging {
        jniLibs {
            useLegacyPackaging = false
        }
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    compileOptions {
        // Cloud builds run JDK 17; bytecode targets must stay <= 17. 11 is the
        // team-verified safe baseline for the PICO Spatial Compose stack.
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    kotlinOptions {
        jvmTarget = "11"
    }
    buildFeatures {
        compose = true
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }

    // The Gradle-synced web/ tree is merged into the APK assets root. The Sync
    // task below populates this generated directory at build time; no second
    // copy of the web core is committed under app/src/main/assets.
    sourceSets {
        getByName("main") {
            assets.srcDir(layout.buildDirectory.dir("generated/web-assets"))
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.annotation)
    implementation(libs.androidx.appcompat)
    implementation(platform(libs.spatial.bom))
    implementation(libs.spatial.core)
    implementation(libs.spatial.foundation)
    implementation(libs.spatial.ui.platform)
    implementation(libs.spatial.ui.foundation)
    implementation(libs.spatial.ui.design)
    implementation(libs.spatial.ui.sense)
    implementation(libs.spatial.ui.tracking)

    // WebViewAssetLoader serves the bundled web core over the virtual
    // https://appassets.androidplatform.net/ origin (no file://, no network).
    implementation(libs.androidx.webkit)

    // JVM unit tests for the host bridge policy (key allow-list, 256 KiB cap,
    // 100 ms vibrate clamp). No Robolectric needed: policy is pure and the
    // Android storage/haptics/locale sides are injected interfaces.
    testImplementation(libs.junit)
}

// Required by PICO Spatial BOM so upstream Compose UI artifacts do not collide with Spatial UI.
configurations.all {
    resolutionStrategy {
        exclude("androidx.compose.ui", "ui")
        exclude("androidx.compose.ui", "ui-graphics")
        exclude("androidx.compose.ui", "ui-text")
        exclude("androidx.compose.foundation", "foundation")
    }
}

// ---------------------------------------------------------------------------
// Web core packaging: web/ is the single source of the game UI (ES modules +
// vendored three.js, no Node build step). Sync it into generated assets on
// every build so the cloud build never invokes Node and git holds no duplicate.
// Tests live in the repository-root /test directory (outside web/); raw source
// images/audio masters live in the asset pipeline workspace outside the repo,
// and web/art only contains processed runtime files. The excludes below guard
// against stray test/source-map/OS files inside web/.
// ---------------------------------------------------------------------------
val syncWebAssets = tasks.register<Sync>("syncWebAssets") {
    group = "meme-museum"
    description = "Copies the web/ ES-module core into generated Android assets."
    from(rootProject.file("web")) {
        exclude("**/*.test.mjs", "**/*.test.js", "**/*.spec.mjs", "**/*.spec.js")
        exclude("**/*.map")
        exclude("**/.DS_Store")
        exclude("**/__tests__/**")
    }
    into(layout.buildDirectory.dir("generated/web-assets"))
}

val verifyWebAssets = tasks.register("verifyWebAssets") {
    group = "verification"
    description = "Fails the build if the synced web core is missing its entry files."
    dependsOn(syncWebAssets)
    doLast {
        val root = syncWebAssets.get().destinationDir
        val required = listOf(
            "index.html",
            "app.mjs",
            "host.mjs",
            "style.css",
            "vendor/three.module.min.js",
            "vendor/three.core.min.js",
        )
        val missing = required.filterNot { root.resolve(it).isFile }
        check(missing.isEmpty()) {
            "web/ asset sync is incomplete; missing: $missing (looked in ${root.absolutePath})"
        }
    }
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

tasks.matching { it.name == "mergeDebugAssets" || it.name == "mergeReleaseAssets" }.configureEach {
    dependsOn(verifyWebAssets)
}
