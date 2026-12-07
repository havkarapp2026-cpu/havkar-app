package online.havkar.app

import java.net.URI

/**
 * Phase-1 experimental shell link policy.
 * Content hosts are locked to Production HAVKAR hosts PLUS the exact Preview #371
 * tip-j alias — never a broad `*.vercel.app` allowlist.
 */
object HavkarLinks {
    /** Canonical public home — always the 15-tile HAVKAR start surface (non-phase1). */
    const val START_URL = "https://havkar.online/"

    /**
     * Preview #371 tip `hm-wa-20261207j` alias host only.
     * Do not widen to other Vercel preview deployments without Owner OK.
     */
    const val MESSENGER_PREVIEW_371_HOST =
        "havkar-app-git-cursor-messe-fec6f7-havkarapp2026-4055s-projects.vercel.app"

    /** Experimental Phase-1 launcher opens Messenger Owner entry on tip j. */
    const val PHASE1_START_URL =
        "https://$MESSENGER_PREVIEW_371_HOST/messenger-owner-entry.html"

    /** When true, launcher/MAIN opens [PHASE1_START_URL] instead of Production Home. */
    const val PHASE1_EXPERIMENTAL_SHELL = true

    fun isAllowedNavigation(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val uri = try {
            URI(url.trim())
        } catch (_: Exception) {
            return false
        }
        if (!uri.scheme.equals("https", ignoreCase = true)) return false
        if (!uri.userInfo.isNullOrEmpty()) return false
        val host = uri.host?.lowercase()?.trim('.') ?: return false
        if (host.isEmpty() || host.contains("..")) return false
        return isAppHost(host) || isSignInHost(host)
    }

    /**
     * Owner micro-test checkout pages must never be the app launch/home surface.
     * Real Services / Buy & Sell checkout flows use other paths and stay allowed.
     */
    fun isOwnerMicroTestPath(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val path = try {
            URI(url.trim()).path?.lowercase() ?: return false
        } catch (_: Exception) {
            return false
        }
        return path.contains("owner-eur1-checkout") ||
            path.contains("owner-jobs-micro") ||
            path.contains("owner-eur1")
    }

    /**
     * Resolve the URL loaded when the Android shell starts or returns via launcher.
     * Phase-1 experimental: launcher opens Preview #371 messenger-owner-entry.
     * Owner EUR micro-test URLs never become start.
     */
    fun resolveLaunchUrl(incoming: String?, launcherIntent: Boolean): String {
        if (launcherIntent) {
            return if (PHASE1_EXPERIMENTAL_SHELL) PHASE1_START_URL else START_URL
        }
        if (!isAllowedNavigation(incoming)) {
            return if (PHASE1_EXPERIMENTAL_SHELL) PHASE1_START_URL else START_URL
        }
        if (!isAppContentUrl(incoming)) {
            return if (PHASE1_EXPERIMENTAL_SHELL) PHASE1_START_URL else START_URL
        }
        if (isOwnerMicroTestPath(incoming)) {
            return if (PHASE1_EXPERIMENTAL_SHELL) PHASE1_START_URL else START_URL
        }
        return incoming!!.trim()
    }

    fun isAppContentUrl(url: String?): Boolean {
        if (!isAllowedNavigation(url)) return false
        val host = try {
            URI(url!!.trim()).host?.lowercase()?.trim('.') ?: return false
        } catch (_: Exception) {
            return false
        }
        return isAppHost(host)
    }

    /** True when WebView may grant getUserMedia for this origin host. */
    fun isAllowedMediaOriginHost(host: String?): Boolean {
        if (host.isNullOrBlank()) return false
        val h = host.lowercase().trim('.')
        if (h.isEmpty() || h.contains("..")) return false
        return isAppHost(h)
    }

    fun isAppHost(host: String): Boolean {
        val h = host.lowercase().trim('.')
        if (h == MESSENGER_PREVIEW_371_HOST) return true
        if (h == "havkar-app.vercel.app" || h == "havkar.online" || h == "www.havkar.online") {
            return true
        }
        if (!h.endsWith(".havkar.online")) return false
        val prefix = h.removeSuffix(".havkar.online")
        return prefix.isNotEmpty() && prefix != "."
    }

    private fun isSignInHost(host: String): Boolean {
        if (host == "accounts.google.com") return true
        if (!host.endsWith(".supabase.co")) return false
        val prefix = host.removeSuffix(".supabase.co")
        return prefix.isNotEmpty() && prefix != "."
    }
}
