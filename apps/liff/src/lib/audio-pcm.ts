export function downsampleFloat32ToInt16(
  buffer: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      const s = Math.max(-1, Math.min(1, buffer[i] ?? 0));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.floor(buffer.length / ratio);
  const out = new Int16Array(outputLength);

  let offsetBuffer = 0;
  for (let i = 0; i < outputLength; i++) {
    const nextOffsetBuffer = Math.min(
      buffer.length,
      Math.round((i + 1) * ratio)
    );
    let accum = 0;
    let count = 0;
    for (let j = offsetBuffer; j < nextOffsetBuffer; j++) {
      accum += buffer[j] ?? 0;
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const evenLength = bytes.byteLength - (bytes.byteLength % 2);
  return new Int16Array(bytes.buffer, 0, evenLength / 2);
}

/**
 * Encodes an array of 16-bit mono PCM chunks into standard 44-byte header WAV bytes.
 */
export function encodeInt16ChunksToWavBytes(
  chunks: Int16Array[],
  sampleRate = 16000
): Uint8Array {
  let totalSamples = 0;
  for (const c of chunks) {
    totalSamples += c.length;
  }
  const dataBytes = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let writeOffset = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i += 1) {
      view.setInt16(writeOffset, c[i]!, true);
      writeOffset += 2;
    }
  }

  return new Uint8Array(buffer);
}

export function encodeInt16ChunksToWavBlob(
  chunks: Int16Array[],
  sampleRate = 16000
): Blob {
  const bytes = encodeInt16ChunksToWavBytes(chunks, sampleRate);
  return new Blob([bytes.buffer as ArrayBuffer], { type: "audio/wav" });
}

export class PcmPlaybackQueue {
  private readonly context: AudioContext;
  private readonly sampleRate: number;
  private readonly initialBufferSec = 0.16;
  private readonly inputGain: GainNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly makeupGain: GainNode;
  private readonly limiter: DynamicsCompressorNode;
  private readonly analyser: AnalyserNode;
  private readonly analyserBuffer: Uint8Array<ArrayBuffer>;
  private readonly masterGain: GainNode;
  private smoothedGain = 1.0;
  private nextStartTime = 0;
  private lastPlaybackEndAtMs = 0;
  private underrunCount = 0;
  private hasScheduledInTurn = false;
  private activeSources = new Set<AudioBufferSourceNode>();

  constructor(context: AudioContext, sampleRate = 24000, initialVolume = 0.72) {
    this.context = context;
    this.sampleRate = sampleRate;

    this.inputGain = context.createGain();
    this.inputGain.gain.value = 1.0;

    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 24;
    this.compressor.ratio.value = 2.2;
    this.compressor.attack.value = 0.012;
    this.compressor.release.value = 0.25;

    this.makeupGain = context.createGain();
    this.makeupGain.gain.value = 1.0;

    this.limiter = context.createDynamicsCompressor();
    this.limiter.threshold.value = -1.5;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.05;

    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.45;
    this.analyserBuffer = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

    this.masterGain = context.createGain();
    this.masterGain.gain.value = Math.max(0, Math.min(1.2, initialVolume));

    this.inputGain.connect(this.compressor);
    this.compressor.connect(this.makeupGain);
    this.makeupGain.connect(this.limiter);
    this.limiter.connect(this.analyser);
    this.analyser.connect(this.masterGain);
    this.masterGain.connect(context.destination);
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1.2, volume));
    this.masterGain.gain.setTargetAtTime(clamped, this.context.currentTime, 0.03);
  }

  enqueue(base64Pcm: string): void {
    if (this.context.state !== "running") {
      void this.context.resume().catch(() => {});
    }
    const pcm16 = base64ToInt16(base64Pcm);
    if (pcm16.length === 0) return;

    const float32 = new Float32Array(pcm16.length);
    let sumSquares = 0;
    for (let i = 0; i < pcm16.length; i++) {
      const sample = pcm16[i] ?? 0;
      const v = sample / (sample < 0 ? 0x8000 : 0x7fff);
      float32[i] = v;
      sumSquares += v * v;
    }

    const chunkRms = Math.sqrt(sumSquares / Math.max(1, float32.length));
    if (chunkRms > 0.012) {
      const targetGain = Math.max(0.75, Math.min(1.18, 0.11 / chunkRms));
      this.smoothedGain = this.smoothedGain * 0.85 + targetGain * 0.15;
      this.inputGain.gain.setTargetAtTime(
        this.smoothedGain,
        this.context.currentTime,
        0.1
      );
    }

    const now = this.context.currentTime;
    const isFreshOrUnderrun =
      this.nextStartTime === 0 || this.nextStartTime < now + 0.005;

    if (isFreshOrUnderrun) {
      if (
        this.nextStartTime !== 0 &&
        this.nextStartTime < now + 0.005 &&
        this.hasScheduledInTurn
      ) {
        this.underrunCount += 1;
      }
      this.nextStartTime = now + this.initialBufferSec;
      this.hasScheduledInTurn = true;

      // Apply a 2ms fade-in on fresh-start or underrun recovery chunks to avoid clicks.
      const fadeSamples = Math.min(48, float32.length);
      for (let i = 0; i < fadeSamples; i++) {
        float32[i] = (float32[i] ?? 0) * (i / fadeSamples);
      }
    }

    const audioBuffer = this.context.createBuffer(
      1,
      float32.length,
      this.sampleRate
    );
    audioBuffer.getChannelData(0).set(float32);

    const source = this.context.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.inputGain);

    source.onended = () => {
      this.activeSources.delete(source);
    };
    this.activeSources.add(source);
    source.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;
    this.lastPlaybackEndAtMs =
      Date.now() + Math.max(0, (this.nextStartTime - this.context.currentTime) * 1000);
  }

  getUnderrunCount(): number {
    return this.underrunCount;
  }

  resetTurnStats(): void {
    this.underrunCount = 0;
    this.hasScheduledInTurn = false;
    if (this.activeSources.size === 0) {
      this.nextStartTime = 0;
      this.smoothedGain = 1.0;
      this.inputGain.gain.setTargetAtTime(1.0, this.context.currentTime, 0.05);
    }
  }

  isPlayingOrTail(tailMs = 350): boolean {
    return (
      this.activeSources.size > 0 ||
      Date.now() < this.lastPlaybackEndAtMs + tailMs
    );
  }

  getOutputLevel(): number {
    if (this.activeSources.size === 0) return 0;
    this.analyser.getByteTimeDomainData(this.analyserBuffer);
    let sumSquares = 0;
    for (let i = 0; i < this.analyserBuffer.length; i++) {
      const normalized = ((this.analyserBuffer[i] ?? 128) - 128) / 128;
      sumSquares += normalized * normalized;
    }
    const rms = Math.sqrt(sumSquares / Math.max(1, this.analyserBuffer.length));
    return rms < 0.012 ? 0 : Math.min(1, rms * 3.8);
  }

  clear(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.lastPlaybackEndAtMs = 0;
    this.underrunCount = 0;
    this.hasScheduledInTurn = false;
    this.smoothedGain = 1.0;
    this.inputGain.gain.setTargetAtTime(1.0, this.context.currentTime, 0.05);
  }
}

export interface MicCaptureOptions {
  context: AudioContext;
  stream: MediaStream;
  onPcmChunk: (pcm16k: Int16Array, rms: number) => void;
  onLevel?: (level: number) => void;
}

export class MicCapture {
  private readonly stream: MediaStream;
  private readonly source: MediaStreamAudioSourceNode;
  private readonly processor: ScriptProcessorNode;
  private readonly zeroGain: GainNode;
  private muted = false;
  private lastLevelEmitAt = 0;
  private lastEmittedLevel = -1;

  constructor({ context, stream, onPcmChunk, onLevel }: MicCaptureOptions) {
    this.stream = stream;
    this.source = context.createMediaStreamSource(stream);
    this.processor = context.createScriptProcessor(4096, 1, 1);
    this.zeroGain = context.createGain();
    this.zeroGain.gain.value = 0;

    const emitLevel = (scaled: number, now: number) => {
      if (!onLevel) return;
      if (scaled === 0 && this.lastEmittedLevel !== 0) {
        this.lastEmittedLevel = 0;
        this.lastLevelEmitAt = now;
        onLevel(0);
        return;
      }
      if (
        now - this.lastLevelEmitAt >= 90 &&
        Math.abs(scaled - this.lastEmittedLevel) >= 0.03
      ) {
        this.lastEmittedLevel = scaled;
        this.lastLevelEmitAt = now;
        onLevel(scaled);
      }
    };

    this.processor.onaudioprocess = (event) => {
      const now = Date.now();
      const input = event.inputBuffer.getChannelData(0);
      if (this.muted) {
        emitLevel(0, now);
        return;
      }

      let sumSquares = 0;
      for (let i = 0; i < input.length; i++) {
        const s = input[i] ?? 0;
        sumSquares += s * s;
      }
      const rms = Math.sqrt(sumSquares / Math.max(1, input.length));
      emitLevel(Math.min(1, rms * 4), now);

      const pcm16k = downsampleFloat32ToInt16(input, context.sampleRate, 16000);
      if (pcm16k.length > 0) {
        onPcmChunk(pcm16k, rms);
      }
    };

    this.source.connect(this.processor);
    this.processor.connect(this.zeroGain);
    this.zeroGain.connect(context.destination);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const track of this.stream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  stop(): void {
    this.processor.onaudioprocess = null;
    try {
      this.source.disconnect();
      this.processor.disconnect();
      this.zeroGain.disconnect();
    } catch {
      // Ignore disconnect errors during teardown
    }
    for (const track of this.stream.getTracks()) {
      track.stop();
    }
  }
}

export async function requestMicrophoneStream(): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    const err = new Error(
      "หน้านี้ไม่ได้เปิดผ่าน HTTPS ที่ปลอดภัย จึงเข้าถึงไมโครโฟนไม่ได้"
    );
    err.name = "InsecureContextError";
    throw err;
  }

  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1
    }
  });
}
