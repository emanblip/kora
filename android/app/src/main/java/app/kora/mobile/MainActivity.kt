package app.kora.mobile

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.speech.RecognizerIntent
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Locale

/**
 * Small, dependency-free WebView wrapper for Kora.
 *
 * It loads the public Kora URL from BuildConfig.KORA_START_URL, handles image
 * and file picks, receives shared text from other Android apps, connects the
 * page's mic button to Android's speech recognizer, and saves files exported
 * by the web app (backup, HTML, chat image) to Downloads. All chats and keys
 * stay inside the WebView's local storage, like the browser version.
 */
class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    private val fileLock = Any()
    private var pendingFileName: String? = null
    private var pendingMime: String = "application/octet-stream"
    private val pendingBytes = ByteArrayOutputStream()

    companion object {
        private const val FILE_CHOOSER_REQUEST = 1001
        private const val SPEECH_REQUEST = 1002
    }

    private val lightChromeColor = 0xFFF3EFE6.toInt()
    private val darkChromeColor = 0xFF12110E.toInt()

    // Runs after each page load: reports the page's theme-color and keeps watching
    // it, so the system bar area matches the app's light or dark theme.
    private val themeWatchScript = """
        (function () {
          function report() {
            var meta = document.querySelector('meta[name="theme-color"]');
            if (meta && window.KoraAndroid) window.KoraAndroid.chromeColor(meta.content || '');
          }
          report();
          var meta = document.querySelector('meta[name="theme-color"]');
          if (meta && window.MutationObserver && !window.__koraThemeWatch) {
            new MutationObserver(report).observe(meta, { attributes: true, attributeFilter: ['content'] });
            window.__koraThemeWatch = true;
          }
        })();
    """.trimIndent()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        webView.layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        setContentView(webView)

        // Android 15+ draws apps edge-to-edge. Keep the page between the system
        // bars and the keyboard, and paint the bar area in the app's own color.
        val systemDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        setChromeColor(if (systemDark) darkChromeColor else lightChromeColor)
        webView.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or
                        WindowInsets.Type.displayCutout() or
                        WindowInsets.Type.ime(),
                )
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            } else {
                @Suppress("DEPRECATION")
                view.setPadding(
                    insets.systemWindowInsetLeft,
                    insets.systemWindowInsetTop,
                    insets.systemWindowInsetRight,
                    insets.systemWindowInsetBottom,
                )
            }
            insets
        }

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString KoraAndroid/1.0"
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) {
                view.evaluateJavascript(themeWatchScript, null)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val target = request.url
                val home = Uri.parse(BuildConfig.KORA_START_URL)
                if ((target.scheme == "https" || target.scheme == "http") && target.host == home.host) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, target))
                    true
                } catch (_: Exception) {
                    true
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams,
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                return try {
                    startActivityForResult(fileChooserParams.createIntent(), FILE_CHOOSER_REQUEST)
                    true
                } catch (_: Exception) {
                    fileChooserCallback = null
                    false
                }
            }
        }

        webView.addJavascriptInterface(KoraBridge(), "KoraAndroid")
        webView.loadUrl(startUrl(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            webView.loadUrl(startUrl(intent))
        }
    }

    private fun startUrl(source: Intent?): String {
        val base = BuildConfig.KORA_START_URL
        if (source?.action == Intent.ACTION_SEND && source.type == "text/plain") {
            val text = source.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
            val subject = source.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
            val builder = Uri.parse(base).buildUpon().appendPath("share")
            if (subject.isNotBlank()) builder.appendQueryParameter("title", subject)
            if (text.isNotBlank()) builder.appendQueryParameter("text", text)
            return builder.build().toString()
        }
        return base
    }

    inner class KoraBridge {
        @JavascriptInterface
        fun beginFile(name: String, mime: String): Boolean = synchronized(fileLock) {
            try {
                pendingFileName = safeFileName(name)
                pendingMime = mime.ifBlank { "application/octet-stream" }
                pendingBytes.reset()
                true
            } catch (_: Exception) {
                pendingFileName = null
                pendingBytes.reset()
                false
            }
        }

        @JavascriptInterface
        fun appendFileChunk(base64: String): Boolean = synchronized(fileLock) {
            if (pendingFileName == null) {
                false
            } else {
                try {
                    pendingBytes.write(Base64.decode(base64, Base64.DEFAULT))
                    true
                } catch (_: Exception) {
                    pendingFileName = null
                    pendingBytes.reset()
                    false
                }
            }
        }

        @JavascriptInterface
        fun finishFile(): Boolean {
            var name: String? = null
            var mime = "application/octet-stream"
            var bytes = ByteArray(0)
            synchronized(fileLock) {
                name = pendingFileName
                mime = pendingMime
                bytes = pendingBytes.toByteArray()
                pendingFileName = null
                pendingBytes.reset()
            }
            val finalName = name
            if (finalName == null) return false
            return writeToDownloads(finalName, mime, bytes)
        }

        @JavascriptInterface
        fun chromeColor(value: String) {
            val color = parseColor(value) ?: return
            runOnUiThread { setChromeColor(color) }
        }

        @JavascriptInterface
        fun startVoice() {
            runOnUiThread {
                try {
                    val speech = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(
                            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
                        )
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                        putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to Kora")
                    }
                    startActivityForResult(speech, SPEECH_REQUEST)
                } catch (_: Exception) {
                    callJs("window.__koraVoiceError && window.__koraVoiceError('voice')")
                }
            }
        }
    }

    private fun callJs(script: String) {
        runOnUiThread {
            if (::webView.isInitialized) webView.evaluateJavascript(script, null)
        }
    }

    private fun parseColor(value: String): Int? {
        val text = value.trim()
        val hex = when {
            text.length == 7 && text.startsWith("#") -> text
            text.length == 4 && text.startsWith("#") ->
                "#" + text.substring(1).map { "$it$it" }.joinToString("")
            else -> return null
        }
        return try {
            Color.parseColor(hex)
        } catch (_: Exception) {
            null
        }
    }

    private fun setChromeColor(color: Int) {
        if (::webView.isInitialized) webView.setBackgroundColor(color)
        window.decorView.setBackgroundColor(color)
        val light = Color.luminance(color) > 0.5f
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(if (light) mask else 0, mask)
        } else {
            @Suppress("DEPRECATION")
            var flags = window.decorView.systemUiVisibility
            @Suppress("DEPRECATION")
            val lightStatus = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
            flags = if (light) flags or lightStatus else flags and lightStatus.inv()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                @Suppress("DEPRECATION")
                val lightNav = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                flags = if (light) flags or lightNav else flags and lightNav.inv()
            }
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = flags
        }
    }

    private fun safeFileName(name: String): String {
        val cleaned = name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trim().take(100)
        return cleaned.ifBlank { "kora-file" }
    }

    private fun writeToDownloads(fileName: String, mime: String, bytes: ByteArray): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mime)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
                try {
                    val stream = contentResolver.openOutputStream(uri) ?: error("No output stream")
                    stream.use { it.write(bytes) }
                    val done = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                    contentResolver.update(uri, done, null, null)
                    true
                } catch (_: Exception) {
                    try {
                        contentResolver.delete(uri, null, null)
                    } catch (_: Exception) {
                        // Nothing else to clean up.
                    }
                    false
                }
            } else {
                // Android 7-9: app-specific Downloads folder needs no permission.
                val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                if (!dir.exists()) dir.mkdirs()
                File(dir, fileName).writeBytes(bytes)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)

        if (requestCode == FILE_CHOOSER_REQUEST) {
            val callback = fileChooserCallback
            fileChooserCallback = null
            callback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
            return
        }

        if (requestCode == SPEECH_REQUEST) {
            val text = if (resultCode == RESULT_OK) {
                data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            } else {
                null
            }
            if (!text.isNullOrBlank()) {
                callJs("window.__koraVoiceResult && window.__koraVoiceResult(${JSONObject.quote(text)})")
            } else {
                callJs("window.__koraVoiceError && window.__koraVoiceError('voice')")
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onPause() {
        if (::webView.isInitialized) webView.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) webView.onResume()
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("KoraAndroid")
            webView.destroy()
        }
        super.onDestroy()
    }
}
