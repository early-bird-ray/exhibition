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

  // 카메라 시작
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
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

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const handleShoot = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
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

  const handleRetake = () => setCaptured(null);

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
          ) : captured ? (
            <img src={captured.dataUrl} alt="촬영 결과" className={styles.preview} />
          ) : (
            <video
              ref={videoRef}
              className={styles.video}
              autoPlay
              playsInline
              muted
            />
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
