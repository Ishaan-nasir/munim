package com.munim.app.data

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.util.Base64
import java.io.File

data class RecordedAudio(
    val base64: String,
    val mimeType: String
)

class MunimAudioHelper(private val context: Context) {

    private var recorder: MediaRecorder? = null
    private var recordingFile: File? = null
    private var mediaPlayer: MediaPlayer? = null
    private var playbackFile: File? = null

    fun startRecording(): Boolean {
        stopRecordingCleanup()
        return runCatching {
            val outFile = File(context.cacheDir, "munim_ptt_${System.currentTimeMillis()}.m4a")
            val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            mr.setAudioSource(MediaRecorder.AudioSource.MIC)
            mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mr.setAudioSamplingRate(16000)
            mr.setAudioEncodingBitRate(64000)
            mr.setOutputFile(outFile.absolutePath)
            mr.prepare()
            mr.start()
            recorder = mr
            recordingFile = outFile
            true
        }.getOrElse {
            stopRecordingCleanup()
            false
        }
    }

    fun stopRecording(): RecordedAudio? {
        val mr = recorder ?: return null
        val file = recordingFile
        return try {
            mr.stop()
            mr.reset()
            mr.release()
            recorder = null
            if (file != null && file.exists() && file.length() > 0L) {
                val bytes = file.readBytes()
                file.delete()
                recordingFile = null
                RecordedAudio(
                    base64 = Base64.encodeToString(bytes, Base64.NO_WRAP),
                    mimeType = "audio/mp4"
                )
            } else {
                null
            }
        } catch (_: Exception) {
            stopRecordingCleanup()
            null
        }
    }

    fun playBase64Audio(
        base64Audio: String,
        mimeType: String?,
        onComplete: () -> Unit,
        onError: (String) -> Unit
    ) {
        stopPlayback()
        runCatching {
            val bytes = Base64.decode(base64Audio, Base64.DEFAULT)
            val ext = when {
                mimeType?.contains("mp3", ignoreCase = true) == true ||
                    mimeType?.contains("mpeg", ignoreCase = true) == true -> "mp3"
                mimeType?.contains("ogg", ignoreCase = true) == true -> "ogg"
                else -> "wav"
            }
            val tmpFile = File(context.cacheDir, "munim_reply_${System.currentTimeMillis()}.$ext")
            tmpFile.writeBytes(bytes)
            playbackFile = tmpFile

            val player = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .build()
                )
                setDataSource(tmpFile.absolutePath)
                setOnPreparedListener { it.start() }
                setOnCompletionListener {
                    stopPlayback()
                    onComplete()
                }
                setOnErrorListener { _, what, extra ->
                    stopPlayback()
                    onError("Audio playback error ($what/$extra)")
                    true
                }
                prepareAsync()
            }
            mediaPlayer = player
        }.onFailure { err ->
            stopPlayback()
            onError(err.message ?: "Failed to play audio")
        }
    }

    fun stopPlayback() {
        runCatching {
            mediaPlayer?.let { player ->
                if (player.isPlaying) {
                    player.stop()
                }
                player.reset()
                player.release()
            }
        }
        mediaPlayer = null
        playbackFile?.delete()
        playbackFile = null
    }

    private fun stopRecordingCleanup() {
        runCatching {
            recorder?.reset()
            recorder?.release()
        }
        recorder = null
        recordingFile?.delete()
        recordingFile = null
    }

    fun release() {
        stopRecordingCleanup()
        stopPlayback()
    }
}
