package com.supriya.ai

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

class SupriyaAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: SupriyaAccessibilityService? = null
            private set

        @Volatile
        var autoSkipYouTubeAds: Boolean = true

        @Volatile
        var pendingWhatsAppAutoSend: Boolean = false
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    override fun onInterrupt() {}

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString() ?: return

        if (autoSkipYouTubeAds && pkg == "com.google.android.youtube") {
            skipYouTubeAdIfPresent()
        }

        if (pendingWhatsAppAutoSend && pkg == "com.whatsapp") {
            val root = rootInActiveWindow ?: return
            val sendBtn = findNodeByDescriptionOrId(
                root,
                listOf("Send", "com.whatsapp:id/send")
            )
            if (sendBtn != null) {
                sendBtn.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                pendingWhatsAppAutoSend = false
            }
        }
    }

    fun readCurrentScreen(): JSONObject {
        val root = rootInActiveWindow
        val result = JSONObject()
        if (root == null) {
            result.put("activeApp", "unknown")
            result.put("elements", JSONArray())
            return result
        }

        result.put("activeApp", root.packageName?.toString() ?: "unknown")
        val nodesArray = JSONArray()
        collectScreenNodes(root, nodesArray, 0)
        result.put("elements", nodesArray)
        return result
    }

    private fun collectScreenNodes(
        node: AccessibilityNodeInfo?,
        out: JSONArray,
        depth: Int
    ) {
        if (node == null || depth > 14 || out.length() >= 45) return

        val text = node.text?.toString()?.trim().orEmpty()
        val desc = node.contentDescription?.toString()?.trim().orEmpty()
        val label = text.ifEmpty { desc }

        if (label.isNotEmpty() && (node.isClickable || label.length <= 80)) {
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            val item = JSONObject().apply {
                put("label", label)
                put("clickable", node.isClickable)
                put("scrollable", node.isScrollable)
                put("x", bounds.centerX())
                put("y", bounds.centerY())
            }
            out.put(item)
        }

        for (i in 0 until node.childCount) {
            collectScreenNodes(node.getChild(i), out, depth + 1)
        }
    }

    fun tap(x: Float, y: Float): Boolean {
        val path = Path().apply { moveTo(x, y) }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 80L)
        return dispatchGesture(
            GestureDescription.Builder().addStroke(stroke).build(),
            null,
            null
        )
    }

    fun tapByLabel(targetLabel: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val node = findNodeByDescriptionOrId(root, listOf(targetLabel))
        if (node != null) {
            if (node.isClickable) {
                return node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            return tap(bounds.centerX().toFloat(), bounds.centerY().toFloat())
        }
        return false
    }

    fun swipe(direction: String): Boolean {
        val dm = resources.displayMetrics
        val cx = dm.widthPixels / 2f
        val cy = dm.heightPixels / 2f
        val dx = dm.widthPixels * 0.35f
        val dy = dm.heightPixels * 0.3f

        val (x1, y1, x2, y2) = when (direction.lowercase()) {
            "up" -> listOf(cx, cy + dy, cx, cy - dy)
            "down" -> listOf(cx, cy - dy, cx, cy + dy)
            "left" -> listOf(cx + dx, cy, cx - dx, cy)
            "right" -> listOf(cx - dx, cy, cx + dx, cy)
            else -> listOf(cx, cy + dy, cx, cy - dy)
        }

        val path = Path().apply {
            moveTo(x1, y1)
            lineTo(x2, y2)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 260L)
        return dispatchGesture(
            GestureDescription.Builder().addStroke(stroke).build(),
            null,
            null
        )
    }

    fun scroll(direction: String): Boolean {
        return when (direction.lowercase()) {
            "down" -> swipe("up")
            "up" -> swipe("down")
            "right" -> swipe("left")
            "left" -> swipe("right")
            else -> swipe("up")
        }
    }

    fun skipYouTubeAdIfPresent(): Boolean {
        val root = rootInActiveWindow ?: return false
        val skipNode = findNodeByDescriptionOrId(
            root,
            listOf(
                "Skip Ad",
                "Skip Ads",
                "Skip",
                "com.google.android.youtube:id/skip_ad_button"
            )
        ) ?: return false

        val bounds = Rect()
        skipNode.getBoundsInScreen(bounds)
        val clicked = skipNode.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        return clicked || tap(bounds.centerX().toFloat(), bounds.centerY().toFloat())
    }

    private fun findNodeByDescriptionOrId(
        node: AccessibilityNodeInfo,
        targets: List<String>
    ): AccessibilityNodeInfo? {
        val viewId = node.viewIdResourceName ?: ""
        val text = node.text?.toString() ?: ""
        val desc = node.contentDescription?.toString() ?: ""

        for (target in targets) {
            if (viewId == target ||
                text.equals(target, ignoreCase = true) ||
                desc.equals(target, ignoreCase = true) ||
                text.contains(target, ignoreCase = true)
            ) {
                return node
            }
        }

        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findNodeByDescriptionOrId(child, targets)
            if (match != null) return match
        }
        return null
    }
}
