package com.munim.app.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.munim.app.ui.theme.MunimPalette
import kotlin.math.PI
import kotlin.math.sin

enum class VoiceOrbState {
    IDLE,
    LISTENING,
    THINKING,
    SPEAKING
}

@Composable
fun PulsatingVoiceOrb(
    state: VoiceOrbState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    orbSize: Dp = 152.dp
) {
    val infiniteTransition = rememberInfiniteTransition(label = "voice_orb")

    val ring1 by infiniteTransition.animateFloat(
        initialValue = 0.62f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = when (state) {
                    VoiceOrbState.LISTENING -> 950
                    VoiceOrbState.SPEAKING -> 1100
                    VoiceOrbState.THINKING -> 1400
                    VoiceOrbState.IDLE -> 2200
                },
                easing = FastOutSlowInEasing
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "ring1"
    )

    val ring2 by infiniteTransition.animateFloat(
        initialValue = 0.72f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = when (state) {
                    VoiceOrbState.LISTENING -> 1250
                    VoiceOrbState.SPEAKING -> 1400
                    VoiceOrbState.THINKING -> 1700
                    VoiceOrbState.IDLE -> 2700
                },
                easing = FastOutSlowInEasing
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "ring2"
    )

    val wavePhase by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "wavePhase"
    )

    val activeColor = when (state) {
        VoiceOrbState.LISTENING -> MunimPalette.Vermilion
        VoiceOrbState.SPEAKING -> MunimPalette.ForestAccent
        VoiceOrbState.THINKING -> MunimPalette.Amber
        VoiceOrbState.IDLE -> MunimPalette.ForestGreen
    }

    val ringColor = when (state) {
        VoiceOrbState.LISTENING -> MunimPalette.Vermilion
        else -> MunimPalette.ForestAccent
    }

    Box(
        modifier = modifier.size(orbSize),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val maxR = size.minDimension / 2f
            drawCircle(
                color = ringColor.copy(alpha = if (state == VoiceOrbState.IDLE) 0.08f else 0.14f),
                radius = maxR * ring2
            )
            drawCircle(
                color = ringColor.copy(alpha = if (state == VoiceOrbState.IDLE) 0.14f else 0.24f),
                radius = maxR * 0.84f * ring1
            )
            drawCircle(
                color = MunimPalette.ForestGreen.copy(alpha = 0.18f),
                radius = maxR * 0.68f
            )
        }

        Box(
            modifier = Modifier
                .size(orbSize * 0.56f)
                .shadow(8.dp, CircleShape, clip = false)
                .clip(CircleShape)
                .background(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            activeColor,
                            if (state == VoiceOrbState.LISTENING) Color(0xFF991B1B) else MunimPalette.ForestDeep
                        )
                    )
                )
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onClick
                ),
            contentAlignment = Alignment.Center
        ) {
            if (state == VoiceOrbState.LISTENING || state == VoiceOrbState.SPEAKING) {
                LiveWaveformBars(
                    phase = wavePhase,
                    barColor = Color.White,
                    modifier = Modifier.height(28.dp)
                )
            } else {
                Icon(
                    imageVector = when (state) {
                        VoiceOrbState.THINKING -> Icons.Rounded.GraphicEq
                        VoiceOrbState.IDLE -> Icons.Rounded.Mic
                        else -> Icons.Rounded.Stop
                    },
                    contentDescription = "Voice orb",
                    tint = Color.White,
                    modifier = Modifier.size(34.dp)
                )
            }
        }
    }
}

@Composable
fun LiveWaveformBars(
    phase: Float,
    barColor: Color,
    modifier: Modifier = Modifier,
    barCount: Int = 5
) {
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        for (i in 0 until barCount) {
            val offset = i * 0.85f
            val normalized = ((sin(phase + offset) + 1f) / 2f).coerceIn(0.2f, 1f)
            Box(
                modifier = Modifier
                    .width(4.dp)
                    .height((8 + 20 * normalized).dp)
                    .clip(RoundedCornerShape(50))
                    .background(barColor)
            )
        }
    }
}

@Composable
fun PulsatingCenterMicFab(
    isActive: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val infiniteTransition = rememberInfiniteTransition(label = "center_fab")
    val pulse by infiniteTransition.animateFloat(
        initialValue = 0.82f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(1600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "fab_pulse"
    )

    Box(
        modifier = modifier.size(64.dp),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            drawCircle(
                color = MunimPalette.ForestAccent.copy(alpha = if (isActive) 0.28f else 0.16f),
                radius = (size.minDimension / 2f) * pulse
            )
        }
        Box(
            modifier = Modifier
                .size(52.dp)
                .shadow(6.dp, CircleShape)
                .clip(CircleShape)
                .background(
                    if (isActive) MunimPalette.Vermilion else MunimPalette.ForestGreen
                )
                .clickable(onClick = onClick),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Rounded.Mic,
                contentDescription = "Ask Munim by voice",
                tint = Color.White,
                modifier = Modifier.size(26.dp)
            )
        }
    }
}
