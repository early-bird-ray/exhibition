import { useEffect, useRef, useState } from "react";
import styles from "./CameraCaptureModal.module.css";

export type CameraCaptureModalProps = {
  /** 촬영 완료 후 사용자가 "저장하기"를 누르면 호출 — File 객체 반환 */
  onCapture: (file: File) => void;
  onClose: () => void;
};

export function CameraCaptureModal({ onCapture, onClose }: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [captured, setCaptured] = useState<{ blob: Blob; dataUrl: string } | null>(null);
  const [error, setError] = useState("");

  // 카메라 시작 (마운트 시 1회)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const videoConstraints: MediaTrackConstraints = {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        };
        // 자동초점 (지원 기기만 적용)
        (videoConstraints as { advanced?: unknown[] }).advanced = [
          { focusMode: "continuous" },
        ];
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        setError(
          "카메라를 열 수 없습니다. 권한을 허용했는지 확인해 주세요. (" +
            (err instanceof Error ? err.message : String(err)) +
            ")",
        );
      }
    })();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  // 다시찍기 후 video 엘리먼트가 새로 마운트되면 stream 다시 붙이기
  useEffect(() => {
    if (captured) return; // 미리보기 상태 — video 안 보임
    if (!videoRef.current || !streamRef.current) return;
    if (videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => undefined);
    }
  }, [captured]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  // 탭/클릭으로 초점 맞추기 (지원 기기)
  const handleVideoTap = async () => {
    const stream = streamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ focusMode: "single-shot" }],
      } as unknown as MediaTrackConstraints);
      setTimeout(() => {
        track.applyConstraints({
          advanced: [{ focusMode: "continuous" }],
        } as unknown as MediaTrackConstraints).catch(() => undefined);
      }, 1500);
    } catch {
      /* 지원 안 하는 기기 무시 */
    }
  };

  const handleShoot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const reader = new FileReader();
        reader.onload = () => {
          setCaptured({ blob, dataUrl: reader.result as string });
        };
        reader.readAsDataURL(blob);
      },
      "image/jpeg",
      0.92,
    );
  };

  const handleRetake = () => {
    setCaptured(null);
    // useEffect가 stream 재연결 처리
  };

  const handleSave = () => {
    if (!captured) return;
    const fileName = `사진_${Date.now()}.jpg`;
    const file = new File([captured.blob], fileName, { type: "image/jpeg" });
    onCapture(file);
  };

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2 className={styles.title}>📷 카메라</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className={styles.viewport}>
          {error ? (
            <div className={styles.error}>{error}</div>
          ) : (
            <>
              {/* video는 항상 마운트해서 stream을 유지 */}
              <video
                ref={videoRef}
                className={styles.video}
                autoPlay
                playsInline
                muted
                onClick={handleVideoTap}
                style={{ display: captured ? "none" : "block" }}
              />
              {captured && (
                <img src={captured.dataUrl} alt="촬영 결과" className={styles.preview} />
              )}
            </>
          )}
        </div>

        <div className={styles.actions}>
          {captured ? (
            <>
              <button
                type="button"
                className={styles.retakeBtn}
                onClick={handleRetake}
              >
                🔄 다시 찍기
              </button>
              <button
                type="button"
                className={styles.saveBtn}
                onClick={handleSave}
              >
                💾 내 보관함에 저장하기
              </button>
            </>
          ) : (
            <button
              type="button"
              className={styles.shootBtn}
              onClick={handleShoot}
              disabled={!!error}
            >
              📸 촬영
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
