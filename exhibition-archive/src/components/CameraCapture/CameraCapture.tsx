import { useCallback, useRef, useState } from "react";
import { indexPickedFiles } from "../../lib/webArchiveAdapter";
import { extractText } from "../../lib/webTextExtractor";
import styles from "./CameraCapture.module.css";

type MaterialRecord = Awaited<ReturnType<typeof indexPickedFiles>>[number];

export interface CameraCaptureProps {
  onFilesAdded: (materials: MaterialRecord[]) => void;
  onProgress?: (msg: string) => void;
}

export function CameraCapture({ onFilesAdded, onProgress }: CameraCaptureProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");

  const runOcrPipeline = useCallback(
    async (files: File[], materials: MaterialRecord[]) => {
      const total = materials.length;
      for (let i = 0; i < total; i++) {
        const mat = materials[i];
        const file = files[i];
        if (!mat || !file) continue;
        const msg = `처리 중: ${i + 1}/${total} - ${file.name}`;
        setStatus(msg);
        onProgress?.(msg);
        try {
          const dot = file.name.lastIndexOf(".");
          const ext = dot === -1 ? "" : file.name.slice(dot).toLowerCase();
          const { text } = await extractText(file, ext);
          await window.eaArchive?.updateMaterialExtractedText?.(mat.id, text || "");
        } catch (err) {
          const em = `OCR 실패: ${file.name} (${err instanceof Error ? err.message : String(err)})`;
          setStatus(em);
          onProgress?.(em);
        }
      }
      const done = `완료: ${total}개 처리됨`;
      setStatus(done);
      onProgress?.(done);
    },
    [onProgress],
  );

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const files = Array.from(fileList);
      setBusy(true);
      setStatus(`업로드 중: ${files.length}개`);
      onProgress?.(`업로드 중: ${files.length}개`);
      try {
        const materials = await indexPickedFiles(files);
        onFilesAdded(materials);
        await runOcrPipeline(files, materials);
      } catch (err) {
        const em = `오류: ${err instanceof Error ? err.message : String(err)}`;
        setStatus(em);
        onProgress?.(em);
      } finally {
        setBusy(false);
      }
    },
    [onFilesAdded, onProgress, runOcrPipeline],
  );

  return (
    <div className={styles.wrap}>
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.btn}
          disabled={busy}
          onClick={() => cameraRef.current?.click()}
        >
          <span className={styles.icon} aria-hidden>📷</span>
          <span className={styles.label}>사진 촬영</span>
        </button>
        <button
          type="button"
          className={styles.btn}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <span className={styles.icon} aria-hidden>📁</span>
          <span className={styles.label}>파일 선택</span>
        </button>
      </div>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className={styles.hidden}
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className={styles.hidden}
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {status && <div className={styles.status}>{status}</div>}
    </div>
  );
}
