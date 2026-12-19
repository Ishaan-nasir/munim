package com.munim.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import com.munim.app.ui.MunimTab
import com.munim.app.ui.MunimViewModel
import com.munim.app.ui.components.PulsatingCenterMicFab
import com.munim.app.ui.components.VoiceOrbState
import com.munim.app.ui.screens.AdvisorScreen
import com.munim.app.ui.screens.HomeScreen
import com.munim.app.ui.screens.LedgerScreen
import com.munim.app.ui.screens.VendorsScreen
import com.munim.app.ui.screens.VerdictScreen
import com.munim.app.ui.screens.VoiceSheet
import com.munim.app.ui.theme.MunimPalette
import com.munim.app.ui.theme.MunimTheme
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MunimTheme {
                MunimRootApp()
            }
        }
    }
}

@Composable
private fun MunimRootApp(
    viewModel: MunimViewModel = viewModel()
) {
    val context = LocalContext.current
    val state by viewModel.uiState.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }

    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

    val takePictureLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture()
    ) { success ->
        val uri = pendingCameraUri
        if (success && uri != null) {
            viewModel.analyzeFileUri(uri)
        }
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            val uri = createTempCaptureUri(context)
            pendingCameraUri = uri
            takePictureLauncher.launch(uri)
        }
    }

    val getContentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) {
            viewModel.analyzeFileUri(uri)
        }
    }

    val audioPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            viewModel.togglePushToTalk()
        }
    }

    LaunchedEffect(state.errorMessage, state.bannerMessage) {
        val msg = state.errorMessage ?: state.bannerMessage
        if (!msg.isNullOrBlank() && !state.isAnalyzing) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearBanner()
        }
    }

    val activeInvoice = state.selectedInvoice
    BackHandler(enabled = activeInvoice != null) {
        viewModel.closeVerdict()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
    ) {
        if (activeInvoice != null) {
            VerdictScreen(
                invoice = activeInvoice,
                isSubmittingDecision = state.isSubmittingDecision,
                onBack = { viewModel.closeVerdict() },
                onAskVoiceAboutInvoice = { viewModel.openVoiceSheet() },
                onSubmitDecision = { decision, note, overrideReason ->
                    viewModel.submitDecision(
                        invoiceId = activeInvoice.id,
                        decision = decision,
                        note = note,
                        duplicateOverrideReason = overrideReason
                    )
                }
            )
        } else {
            Scaffold(
                containerColor = MunimPalette.WarmBeigeBg,
                snackbarHost = {
                    SnackbarHost(hostState = snackbarHostState) { data ->
                        Snackbar(
                            snackbarData = data,
                            containerColor = MunimPalette.InkPrimary,
                            contentColor = MunimPalette.CardSurface
                        )
                    }
                },
                bottomBar = {
                    MunimBottomBar(
                        currentTab = state.currentTab,
                        isVoiceActive = state.voiceOrbState != VoiceOrbState.IDLE,
                        onSelectTab = { viewModel.selectTab(it) },
                        onCenterMicClick = { viewModel.openVoiceSheet() }
                    )
                }
            ) { innerPadding ->
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                ) {
                    when (state.currentTab) {
                        MunimTab.HOME -> HomeScreen(
                            state = state,
                            onCaptureCamera = {
                                val hasCam = ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.CAMERA
                                ) == PackageManager.PERMISSION_GRANTED
                                if (hasCam) {
                                    val uri = createTempCaptureUri(context)
                                    pendingCameraUri = uri
                                    takePictureLauncher.launch(uri)
                                } else {
                                    cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                                }
                            },
                            onPickDocument = {
                                getContentLauncher.launch("*/*")
                            },
                            onRunSample = { sampleId, label ->
                                viewModel.runDemoSample(sampleId, label)
                            },
                            onSeedSamples = { viewModel.seedDemoSamples() },
                            onRefresh = { viewModel.refreshAll() },
                            onOpenInvoice = { invoice -> viewModel.openInvoice(invoice) }
                        )

                        MunimTab.ADVISOR -> AdvisorScreen(
                            state = state,
                            onAskQuestion = { viewModel.askAdvisor(it) },
                            onOpenCitation = { invoiceId -> viewModel.openInvoiceById(invoiceId) }
                        )

                        MunimTab.LEDGER -> LedgerScreen(
                            state = state,
                            onOpenInvoice = { invoice -> viewModel.openInvoice(invoice) }
                        )

                        MunimTab.VENDORS -> VendorsScreen(
                            state = state,
                            onSelectSupplierFilter = { viewModel.selectTab(MunimTab.LEDGER) }
                        )
                    }
                }
            }
        }

        if (state.isVoiceSheetOpen) {
            VoiceSheet(
                state = state,
                onOrbTap = {
                    val hasMic = ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED
                    if (hasMic || state.voiceOrbState != VoiceOrbState.IDLE) {
                        viewModel.togglePushToTalk()
                    } else {
                        audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    }
                },
                onQuickAsk = { prompt -> viewModel.sendVoiceTextQuery(prompt) },
                onOpenCitation = { invoiceId -> viewModel.openInvoiceById(invoiceId) },
                onDismiss = { viewModel.closeVoiceSheet() }
            )
        }
    }
}

@Composable
private fun MunimBottomBar(
    currentTab: MunimTab,
    isVoiceActive: Boolean,
    onSelectTab: (MunimTab) -> Unit,
    onCenterMicClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding(),
        contentAlignment = Alignment.BottomCenter
    ) {
        Surface(
            color = MunimPalette.CardSurface,
            border = BorderStroke(1.dp, MunimPalette.WarmBorder),
            shadowElevation = 6.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(64.dp)
                    .padding(horizontal = 8.dp),
                horizontalArrangement = Arrangement.SpaceAround,
                verticalAlignment = Alignment.CenterVertically
            ) {
                BottomNavItem(
                    label = "Home",
                    icon = Icons.Rounded.Home,
                    selected = currentTab == MunimTab.HOME,
                    onClick = { onSelectTab(MunimTab.HOME) },
                    modifier = Modifier.weight(1f)
                )
                BottomNavItem(
                    label = "Advisor",
                    icon = Icons.Rounded.AutoAwesome,
                    selected = currentTab == MunimTab.ADVISOR,
                    onClick = { onSelectTab(MunimTab.ADVISOR) },
                    modifier = Modifier.weight(1f)
                )
                Spacer(modifier = Modifier.weight(1f))
                BottomNavItem(
                    label = "Ledger",
                    icon = Icons.Rounded.ReceiptLong,
                    selected = currentTab == MunimTab.LEDGER,
                    onClick = { onSelectTab(MunimTab.LEDGER) },
                    modifier = Modifier.weight(1f)
                )
                BottomNavItem(
                    label = "Vendors",
                    icon = Icons.Rounded.Storefront,
                    selected = currentTab == MunimTab.VENDORS,
                    onClick = { onSelectTab(MunimTab.VENDORS) },
                    modifier = Modifier.weight(1f)
                )
            }
        }

        PulsatingCenterMicFab(
            isActive = isVoiceActive,
            onClick = onCenterMicClick,
            modifier = Modifier.offset(y = (-16).dp)
        )
    }
}

@Composable
private fun BottomNavItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val tint = if (selected) MunimPalette.ForestGreen else MunimPalette.InkMuted
    Column(
        modifier = modifier
            .clickable(onClick = onClick)
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = tint,
            modifier = Modifier.size(22.dp)
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = tint
        )
    }
}

private fun createTempCaptureUri(context: Context): Uri {
    val capturesDir = File(context.cacheDir, "captures").apply { mkdirs() }
    val photoFile = File(capturesDir, "munim_bill_${System.currentTimeMillis()}.jpg")
    return FileProvider.getUriForFile(
        context,
        "${context.packageName}.fileprovider",
        photoFile
    )
}
