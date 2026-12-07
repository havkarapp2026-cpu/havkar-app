package online.havkar.app

import java.net.URI

/**
 * Phase-2 experimental shell link policy (tip-o Preview base).
 * Production hosts + exact unpaid Preview aliases. Not a claim that OS-kill
 * background calling is complete without FCM.
 */
object HavkarLinks {
    const val START_URL = "https://havkar.online/"

    /** tip-o Preview alias from sibling PR #378 (hm-wa-20261207o). */
    const val MESSENGER_PREVIEW_TIP_O_HOST =
        "havkar-app-git-cursor-messe-5d57ea-havkarapp2026-4055s-projects.vercel.app"

    /** Phase-2 Preview alias (PR #379 · this branch). */
    const val MESSENGER_PREVIEW_PHASE2_HOST =
        "havkar-app-git-cursor-messe-ed8a05-havkarapp2026-4055s-projects.vercel.app"

    /** tip-m/n aliases kept for deep-link continuity during Owner sideload. */
    const val MESSENGER_PREVIEW_TIP_M_HOST =
        "havkar-app-git-cursor-messe-fec6f7-havkarapp2026-4055s-projects.vercel.app"
    const val MESSENGER_PREVIEW_TIP_N_HOST =
        "havkar-app-git-cursor-messe-623e35-havkarapp2026-4055s-projects.vercel.app"

    /** Launcher start for experimental Phase-2 APK → this Preview. */
    const val PHASE2_START_URL =
        "https://$MESSENGER_PREVIEW_PHASE2_HOST/messenger-owner-entry.html"

    const val PHASE2_EXPERIMENTAL_SHELL = true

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

    fun resolveLaunchUrl(incoming: String?, launcherIntent: Boolean): String {
        if (launcherIntent) {
            return if (PHASE2_EXPERIMENTAL_SHELL) PHASE2_START_URL else START_URL
        }
        if (!isAllowedNavigation(incoming)) {
            return if (PHASE2_EXPERIMENTAL_SHELL) PHASE2_START_URL else START_URL
        }
        if (!isAppContentUrl(incoming)) {
            return if (PHASE2_EXPERIMENTAL_SHELL) PHASE2_START_URL else START_URL
        }
        if (isOwnerMicroTestPath(incoming)) {
            return if (PHASE2_EXPERIMENTAL_SHELL) PHASE2_START_URL else START_URL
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

    fun isAllowedMediaOriginHost(host: String?): Boolean {
        if (host.isNullOrBlank()) return false
        val h = host.lowercase().trim('.')
        if (h.isEmpty() || h.contains("..")) return false
        return isAppHost(h)
    }

    fun isAppHost(host: String): Boolean {
        val h = host.lowercase().trim('.')
        if (
            h == MESSENGER_PREVIEW_PHASE2_HOST ||
            h == MESSENGER_PREVIEW_TIP_O_HOST ||
            h == MESSENGER_PREVIEW_TIP_M_HOST ||
            h == MESSENGER_PREVIEW_TIP_N_HOST
        ) {
            return true
        }
        if (h == "havkar-app.vercel.app" || h == "havkar.online" || h == "www.havkar.online") {
            return true
        }
        // Phase-2 Preview git aliases for this repo only (havkar-app-git-*).
        if (h.endsWith(".vercel.app")) {
            val prefix = h.removeSuffix(".vercel.app")
            if (
                prefix.startsWith("havkar-app-git-") &&
                prefix.contains("havkarapp2026")
            ) {
                return true
            }
        }
        if (!h.endsWith(".havkar.online")) return false
        val prefix = h.removeSuffix(".havkar.online")
        return prefix.isNotEmpty() && prefix != "."
    }

    fun buildIncomingDeepLink(conversationId: String, callId: String): String {
        val host = MESSENGER_PREVIEW_PHASE2_HOST
        val conv = conversationId.trim()
        val call = callId.trim()
        val q = StringBuilder("havkar_db=staging&hm_incoming_call=1")
        if (conv.isNotEmpty()) {
            q.append("&conversation_id=")
                .append(java.net.URLEncoder.encode(conv, Charsets.UTF_8.name()))
        }
        if (call.isNotEmpty()) {
            q.append("&call_id=")
                .append(java.net.URLEncoder.encode(call, Charsets.UTF_8.name()))
        }
        return "https://$host/chat.html?$q"
    }

    fun extractCallId(url: String?): String? {
        if (url.isNullOrBlank()) return null
        return queryParam(url, "call_id")
    }

    fun extractConversationId(url: String?): String? {
        if (url.isNullOrBlank()) return null
        return queryParam(url, "conversation_id")
    }

    fun isIncomingCallDeepLink(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val flag = queryParam(url, "hm_incoming_call")
        return flag == "1" || flag.equals("true", true) || !extractCallId(url).isNullOrBlank()
    }

    private fun queryParam(url: String, key: String): String? {
        val uri = try {
            URI(url.trim())
        } catch (_: Exception) {
            return null
        }
        val raw = uri.rawQuery ?: return null
        raw.split("&").forEach { part ->
            val idx = part.indexOf('=')
            if (idx <= 0) return@forEach
            val k = part.substring(0, idx)
            if (k == key) {
                return try {
                    java.net.URLDecoder.decode(part.substring(idx + 1), Charsets.UTF_8.name())
                } catch (_: Exception) {
                    part.substring(idx + 1)
                }
            }
        }
        return null
    }

    private fun isSignInHost(host: String): Boolean {
        if (host == "accounts.google.com") return true
        if (!host.endsWith(".supabase.co")) return false
        val prefix = host.removeSuffix(".supabase.co")
        return prefix.isNotEmpty() && prefix != "."
    }
}
