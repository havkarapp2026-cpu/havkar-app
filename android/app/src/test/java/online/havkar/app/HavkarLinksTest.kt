package online.havkar.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HavkarLinksTest {
    @Test
    fun allowsHavkarAndTipOHosts() {
        assertTrue(HavkarLinks.isAllowedNavigation(HavkarLinks.START_URL))
        assertTrue(HavkarLinks.isAllowedNavigation("https://havkar-app.vercel.app/"))
        assertTrue(
            HavkarLinks.isAllowedNavigation(
                "https://${HavkarLinks.MESSENGER_PREVIEW_TIP_O_HOST}/messenger-owner-entry.html"
            )
        )
        assertTrue(
            HavkarLinks.isAllowedNavigation(
                "https://${HavkarLinks.MESSENGER_PREVIEW_TIP_M_HOST}/chat.html"
            )
        )
        assertFalse(HavkarLinks.isAllowedNavigation("https://evil.vercel.app/chat.html"))
        assertFalse(
            HavkarLinks.isAllowedNavigation(
                "https://havkar-app.vercel.app.evil.com/messenger-owner-entry.html"
            )
        )
    }

    @Test
    fun phase2LauncherOpensPhase2PreviewEntry() {
        assertEquals(
            HavkarLinks.PHASE2_START_URL,
            HavkarLinks.resolveLaunchUrl(null, launcherIntent = true)
        )
        assertTrue(HavkarLinks.PHASE2_START_URL.contains("messenger-owner-entry.html"))
        assertTrue(HavkarLinks.PHASE2_START_URL.contains("ed8a05"))
    }

    @Test
    fun incomingDeepLinkHelpers() {
        val url = HavkarLinks.buildIncomingDeepLink("conv-1", "call-9")
        assertTrue(url.contains("hm_incoming_call=1"))
        assertTrue(url.contains("call_id=call-9"))
        assertTrue(HavkarLinks.isIncomingCallDeepLink(url))
        assertEquals("call-9", HavkarLinks.extractCallId(url))
        assertEquals("conv-1", HavkarLinks.extractConversationId(url))
        assertFalse(HavkarLinks.isIncomingCallDeepLink("https://havkar.online/chat.html"))
    }

    @Test
    fun mediaOriginOnlyAppHosts() {
        assertTrue(HavkarLinks.isAllowedMediaOriginHost(HavkarLinks.MESSENGER_PREVIEW_TIP_O_HOST))
        assertTrue(HavkarLinks.isAllowedMediaOriginHost("havkar.online"))
        assertFalse(HavkarLinks.isAllowedMediaOriginHost("evil.vercel.app"))
        assertFalse(HavkarLinks.isAllowedMediaOriginHost(null))
    }

    @Test
    fun blocksUnsafeSchemes() {
        assertFalse(HavkarLinks.isAllowedNavigation("http://havkar-app.vercel.app/"))
        assertFalse(HavkarLinks.isAllowedNavigation("javascript:alert(1)"))
        assertFalse(HavkarLinks.isAllowedNavigation("https://havkar.online@evil.com/"))
    }
}
