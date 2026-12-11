import { useCallback, useMemo, useRef } from "react";
import { requestMicrophoneStream } from "../lib/audio-pcm";
import type { SpreadType, VoiceAdapterCallbacks } from "./useGeminiLive";

export interface OpenAISessionConfig {
  token: string;
  model: string;
  webrtcUrl: string;
}

export function useOpenAIRealtime() {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const pausedForCardDrawRef = useRef(false);

  const disconnect = useCallback(() => {
    pausedForCardDrawRef.current = false;
    if (meterTimerRef.current !== null) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (dcRef.current) {
      dcRef.current.close();
      dcRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.srcObject = null;
      audioElRef.current.remove();
      audioElRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    if (!streamRef.current) return;
    for (const track of streamRef.current.getAudioTracks()) {
      track.enabled = !muted;
    }
  }, []);

  const sendToolResponse = useCallback(
    (callId: string, name: string, resultText: string) => {
      pausedForCardDrawRef.current = false;
      setMuted(false);
      const dc = dcRef.current;
      if (!dc || dc.readyState !== "open") return;

      if (callId.startsWith("manual_")) {
        const systemLead =
          name === "trigger_palm_scan"
            ? "[ระบบ: ลูกดวงสแกนฝ่ามือเรียบร้อยแล้ว นี่คือผลวิเคราะห์ลายมือจากระบบ กรุณาเริ่มอ่านคำทำนายเส้นชีวิต เส้นสมอง เส้นหัวใจ เส้นวาสนาอย่างอบอุ่นและกระชับ]"
            : "[ระบบ: ลูกดวงเลือกไพ่เรียบร้อยแล้ว กรุณาอ่านคำทำนายจากผลไพ่นี้]";
        dc.send(
          JSON.stringify({
            type: "conversation.item.create",
            item: {
              type: "message",
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: `${systemLead}\n${resultText}`
                }
              ]
            }
          })
        );
        dc.send(JSON.stringify({ type: "response.create" }));
        return;
      }

      dc.send(
        JSON.stringify({
          type: "conversation.item.create",
          item: {
            type: "function_call_output",
            call_id: callId,
            output: resultText
          }
        })
      );
      dc.send(JSON.stringify({ type: "response.create" }));
    },
    [setMuted]
  );

  const sendOneMinuteWarning = useCallback((isCompanion = false) => {
    const dc = dcRef.current;
    if (!dc || dc.readyState !== "open") return;
    const warningText = isCompanion
      ? "[ระบบแจ้งเตือน: เหลือเวลาคุยในสายนี้อีกประมาณ 1 นาทีครึ่ง กรุณาแจ้งผู้ใช้ด้วยน้ำเสียงนุ่มนวลว่าเวลาสายนี้ใกล้หมดแล้ว จากนั้นช่วยสรุปประเด็นหลักที่คุยกันพร้อม 1 ก้าวเล็กๆ ที่ทำได้จริง และบอกว่าพิมพ์คุยต่อกับอุ่นใจฟรีในแชต LINE ได้เสมอ ห้ามพูดเรื่องดูดวงหรือคำทำนาย]"
      : "[ระบบแจ้งเตือน: เหลือเวลาคุยอีก 1 นาทีสุดท้าย กรุณาสรุปคำทำนายและให้กำลังใจปิดท้ายอย่างอบอุ่น]";
    dc.send(
      JSON.stringify({
        type: "conversation.item.create",
        item: {
          type: "message",
          role: "user",
          content: [
            {
              type: "input_text",
              text: warningText
            }
          ]
        }
      })
    );
  }, []);

  const connect = useCallback(
    async (config: OpenAISessionConfig, cb: VoiceAdapterCallbacks) => {
      disconnect();

      try {
        cb.onLog("กำลังขอสิทธิ์ไมโครโฟนสำหรับ OpenAI WebRTC...");
        const stream = await requestMicrophoneStream();
        streamRef.current = stream;

        const audioCtx = new AudioContext();
        audioCtxRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        const micSource = audioCtx.createMediaStreamSource(stream);
        micSource.connect(analyser);
        const samples = new Uint8Array(analyser.frequencyBinCount);
        meterTimerRef.current = window.setInterval(() => {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (let i = 0; i < samples.length; i++) {
            const v = ((samples[i] ?? 128) - 128) / 128;
            sum += v * v;
          }
          cb.onLevel(pausedForCardDrawRef.current ? 0 : Math.min(1, Math.sqrt(sum / samples.length) * 4));
        }, 80);

        const pc = new RTCPeerConnection();
        pcRef.current = pc;

        const audioEl = document.createElement("audio");
        audioEl.autoplay = true;
        audioEl.setAttribute("playsinline", "true");
        audioEl.style.display = "none";
        document.body.appendChild(audioEl);
        audioElRef.current = audioEl;

        pc.ontrack = (event) => {
          audioEl.srcObject = event.streams[0] ?? null;
        };

        pc.onconnectionstatechange = () => {
          cb.onLog(`WebRTC state: ${pc.connectionState}`);
          if (pc.connectionState === "connected") {
            cb.onConnected();
          } else if (
            pc.connectionState === "failed" ||
            pc.connectionState === "closed"
          ) {
            disconnect();
            cb.onDisconnected(pc.connectionState);
          }
        };

        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }

        const dc = pc.createDataChannel("oai-events");
        dcRef.current = dc;
        dc.onopen = () => cb.onLog("DataChannel oai-events เปิดแล้ว");
        dc.onmessage = (event) => {
          try {
            const ev = JSON.parse(String(event.data)) as {
              type?: string;
              name?: string;
              call_id?: string;
              arguments?: string;
            };
            if (
              ev.type === "response.function_call_arguments.done" &&
              ev.name === "trigger_card_draw"
            ) {
              pausedForCardDrawRef.current = true;
              setMuted(true);
              const parsedArgs = ev.arguments
                ? (JSON.parse(ev.arguments) as Record<string, unknown>)
                : {};
              const rawSpread = parsedArgs.spread_type;
              const spreadType: SpreadType =
                rawSpread === "1_card" || rawSpread === "5_cards" ? rawSpread : "3_cards";
              const question =
                typeof parsedArgs.question === "string" ? parsedArgs.question : "";
              cb.onCardDrawRequested?.({
                callId: ev.call_id || `call_${Date.now()}`,
                name: "trigger_card_draw",
                spreadType,
                question
              });
            } else if (
              ev.type === "response.function_call_arguments.done" &&
              ev.name === "trigger_palm_scan"
            ) {
              pausedForCardDrawRef.current = true;
              setMuted(true);
              const parsedArgs = ev.arguments
                ? (JSON.parse(ev.arguments) as Record<string, unknown>)
                : {};
              const rawHand = parsedArgs.hand_side;
              const handSide: "right" | "left" | undefined =
                rawHand === "left"
                  ? "left"
                  : rawHand === "right"
                    ? "right"
                    : undefined;
              const focusTopic =
                typeof parsedArgs.focus_topic === "string"
                  ? parsedArgs.focus_topic
                  : "";
              cb.onPalmScanRequested?.({
                callId: ev.call_id || `call_palm_${Date.now()}`,
                name: "trigger_palm_scan",
                handSide,
                focusTopic
              });
            }
          } catch {
            // Ignore non-JSON or unrelated DataChannel events
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        cb.onLog(`ส่ง SDP offer ไป OpenAI Realtime (${config.model})...`);
        const sdpRes = await fetch(config.webrtcUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.token}`,
            "Content-Type": "application/sdp"
          },
          body: offer.sdp
        });

        if (!sdpRes.ok) {
          const text = await sdpRes.text().catch(() => "");
          throw new Error(`OpenAI WebRTC handshake failed (${sdpRes.status}): ${text.slice(0, 200)}`);
        }

        const answerSdp = await sdpRes.text();
        await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
        cb.onConnected();
      } catch (err) {
        disconnect();
        cb.onError(err);
      }
    },
    [disconnect, setMuted]
  );

  return useMemo(
    () => ({
      connect,
      disconnect,
      setMuted,
      sendToolResponse,
      sendOneMinuteWarning
    }),
    [connect, disconnect, setMuted, sendToolResponse, sendOneMinuteWarning]
  );
}
