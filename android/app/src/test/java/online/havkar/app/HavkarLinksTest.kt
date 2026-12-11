package online.havkar.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HavkarLinksTest {
    @Test
    fun allowsHavkarHosts() {
        assertTrue(HavkarLinks.START_URL == "https://havkar.online/")
        assertTrue(HavkarLinks.isAllowedNavigation(HavkarLinks.START_URL))
        assertTrue(HavkarLinks.isAllowedNavigation("https://havkar-app.vercel.app/"))
        assertTrue(HavkarLinks.isAllowedNavigation("https://havkar-app.vercel.app/login.html"))
        assertTrue(HavkarLinks.isAllowedNavigation("https://havkar.online/privacy.html"))
        assertTrue(HavkarLinks.isAllowedNavigation("https://www.havkar.online/"))
        assertTrue(HavkarLinks.isAllowedNavigation("https://testnet.havkar.online/events.html"))
        assertTrue(HavkarLinks.isAllowedNavigation("https://staging.havkar.online/signup.html"))
        // tip-m/o unpaid Preview git aliases (HavkarLinks allow; not native tray claim).
        assertTrue(
            HavkarLinks.isAllowedNavigation(
                "https://havkar-app-git-cursor-messe-fec6f7-havkarapp2026-4055s-projects.vercel.app/messenger-owner-entry.html"
            )
        )
        assertTrue(
            HavkarLinks.isAllowedNavigation(
                "https://havkar-app-git-cursor-messe-623e35-havkarapp2026-4055s-projects.vercel.app/chat.html"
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
    fun allowsSignInHostsOnly() {
        assertTrue(HavkarLinks.isAllowedNavigation("https://gispovnciifgikvgpzck.supabase.co/auth/v1/authorize"))
        assertTrue(HavkarLinks.isAllowedNavigation("https://accounts.google.com/o/oauth2/v2/auth"))
        assertFalse(HavkarLinks.isAllowedNavigation("https://supabase.co/"))
        assertFalse(HavkarLinks.isAllowedNavigation("https://accounts.google.com.evil.com/"))
        assertFalse(HavkarLinks.isAllowedNavigation("https://evil.supabase.co.attacker.test/"))
    }

    @Test
    fun blocksOtherWebAndUnsafeSchemes() {
        assertFalse(HavkarLinks.isAllowedNavigation("https://evil.vercel.app/"))
        assertFalse(HavkarLinks.isAllowedNavigation("https://havkar-app.vercel.app.evil.com/"))
        assertFalse(HavkarLinks.isAllowedNavigation("https://not-havkar.online/"))
        assertFalse(HavkarLinks.isAllowedNavigation("http://havkar-app.vercel.app/"))
        assertFalse(HavkarLinks.isAllowedNavigation("javascript:alert(1)"))
        assertFalse(HavkarLinks.isAllowedNavigation("https://havkar.online@evil.com/"))
        assertFalse(HavkarLinks.isAllowedNavigation(null))
        assertFalse(HavkarLinks.isAllowedNavigation("   "))
    }

    @Test
    fun launcherAlwaysOpensHomeNotOwnerEur1() {
        assertTrue(HavkarLinks.isOwnerMicroTestPath("https://havkar.online/owner-eur1-checkout.html"))
        assertTrue(
            HavkarLinks.isOwnerMicroTestPath(
                "https://havkar.online/owner-eur1-checkout.html?mode=services&service_id=12"
            )
        )
        assertFalse(HavkarLinks.isOwnerMicroTestPath("https://havkar.online/services.html"))
        assertFalse(HavkarLinks.isOwnerMicroTestPath("https://havkar.online/buy-sell.html"))
        assertEquals(
            HavkarLinks.START_URL,
            HavkarLinks.resolveLaunchUrl(
                "https://havkar.online/owner-eur1-checkout.html?mode=services",
                launcherIntent = true
            )
        )
        assertEquals(
            HavkarLinks.START_URL,
            HavkarLinks.resolveLaunchUrl(
                "https://havkar.online/owner-eur1-checkout.html",
                launcherIntent = false
            )
        )
        assertEquals(
            "https://havkar.online/chat.html?conversation_id=1",
            HavkarLinks.resolveLaunchUrl(
                "https://havkar.online/chat.html?conversation_id=1",
                launcherIntent = false
            )
        )
        assertEquals(
            HavkarLinks.START_URL,
            HavkarLinks.resolveLaunchUrl(null, launcherIntent = true)
        )
    }
}
