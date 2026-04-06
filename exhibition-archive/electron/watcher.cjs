/**
 * Folder Watcher — 프로젝트 폴더의 새 파일을 감지해 자동으로 인덱싱 트리거
 *
 * [신규 2026-04-05]
 * - fs.watch 또는 chokidar 기반 폴더 모니터링
 * - 새 이미지/PDF 파일 감지 → 인덱싱 자동 트리거
 * - 삭제/이동 파일 감지 → DB 동기화
 * - Electron IPC 이벤트로 Renderer에 알림
 */

const fs = require("node:fs");
const path = require("node:path");

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"]);
const PDF_EXTS = new Set([".pdf"]);
const ALL_EXTS = new Set([...IMAGE_EXTS, ...PDF_EXTS]);

/**
 * 파일 확장자가 지원되는지 확인
 */
function isSupportedFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ALL_EXTS.has(ext);
}

/**
 * FolderWatcher 클래스
 */
class FolderWatcher {
  constructor(options = {}) {
    this.folderPath = options.folderPath || null;
    this.watchPath = options.watchPath || null;
    this.enabled = false;
    this.watcher = null;
    this.pendingFiles = new Map(); // filePath -> { addedAt, size }
    this.debounceTimers = new Map(); // filePath -> timer
    this.DEBOUNCE_MS = 2000; // 2초 대기 (파일 쓰기 완료를 기다림)

    // 콜백
    this.onFileAdded = options.onFileAdded || null;
    this.onFileChanged = options.onFileChanged || null;
    this.onFileDeleted = options.onFileDeleted || null;
    this.onError = options.onError || null;
  }

  /**
   * 감시 시작
   */
  start(folderPath) {
    if (this.watcher) {
      this.stop();
    }

    const targetPath = folderPath || this.watchPath;
    if (!targetPath || !fs.existsSync(targetPath)) {
      this._emitError("Folder does not exist: " + targetPath);
      return false;
    }

    this.folderPath = targetPath;
    this.watchPath = targetPath;

    try {
      // fs.watch 사용 (Node.js 내장, 순수 폴링)
      this.watcher = fs.watch(
        targetPath,
        { recursive: true },
        this._handleWatchEvent.bind(this)
      );

      this.watcher.on("error", (err) => {
        this._emitError("Watcher error: " + err.message);
      });

      this.enabled = true;
      console.log("[watcher] Started watching: " + targetPath);
      return true;
    } catch (err) {
      this._emitError("Failed to start watcher: " + err.message);
      return false;
    }
  }

  /**
   * 감시 중지
   */
  stop() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    // 모든 debounce 타이머 취소
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
    this.enabled = false;
    console.log("[watcher] Stopped watching: " + this.folderPath);
  }

  /**
   * 파일 시스템 이벤트 핸들러
   */
  _handleWatchEvent(eventType, filename) {
    if (!filename) return;

    const fullPath = path.join(this.folderPath, filename);
    const ext = path.extname(filename).toLowerCase();

    // 지원하지 않는 파일 타입이면 무시
    if (!ALL_EXTS.has(ext)) return;

    switch (eventType) {
      case "rename":
        this._handleRename(fullPath, filename);
        break;
      case "change":
        this._handleChange(fullPath, filename);
        break;
    }
  }

  /**
   * rename 이벤트 처리 (파일 추가 또는 삭제)
   */
  _handleRename(fullPath, filename) {
    const exists = fs.existsSync(fullPath);

    if (exists) {
      // 새 파일 또는 파일 이름 변경
      if (isSupportedFile(fullPath)) {
        this._debounceFile(fullPath, "add");
      }
    } else {
      // 파일 삭제
      this.pendingFiles.delete(fullPath);
      const timer = this.debounceTimers.get(fullPath);
      if (timer) {
        clearTimeout(timer);
        this.debounceTimers.delete(fullPath);
      }

      if (this.onFileDeleted) {
        this.onFileDeleted({ filePath: fullPath, fileName: filename });
      }
    }
  }

  /**
   * change 이벤트 처리 (파일 수정)
   */
  _handleChange(fullPath, filename) {
    if (isSupportedFile(fullPath)) {
      this._debounceFile(fullPath, "change");
    }
  }

  /**
   * Debounce — 같은 파일에 대한 연속적인 이벤트를 묶음
   */
  _debounceFile(fullPath, event) {
    // 기존 타이머 취소
    const existingTimer = this.debounceTimers.get(fullPath);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      this.debounceTimers.delete(fullPath);
      this._processFile(fullPath, event);
    }, this.DEBOUNCE_MS);

    this.debounceTimers.set(fullPath, timer);
  }

  /**
   * 파일 처리 (인덱싱 트리거)
   */
  _processFile(fullPath, event) {
    if (!fs.existsSync(fullPath)) return;

    let stat;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      return;
    }

    // 빈 파일 무시
    if (stat.size === 0) return;

    const info = {
      filePath: fullPath.replace(/\\/g, "/"),
      fileName: path.basename(fullPath),
      relativePath: path.relative(this.folderPath, fullPath).replace(/\\/g, "/"),
      size: stat.size,
      modified: stat.mtime.toISOString(),
    };

    if (event === "add" || event === "change") {
      this.pendingFiles.set(fullPath, { ...info, detectedAt: Date.now() });

      if (event === "add" && this.onFileAdded) {
        this.onFileAdded(info);
      } else if (event === "change" && this.onFileChanged) {
        this.onFileChanged(info);
      }
    }
  }

  /**
   * 대기 중인 새 파일 목록 반환
   */
  getPendingFiles() {
    return [...this.pendingFiles.values()];
  }

  /**
   * 대기 파일 목록 초기화 (인덱싱 완료 후 호출)
   */
  clearPending() {
    this.pendingFiles.clear();
  }

  /**
   * 특정 파일을 대기 목록에서 제거 (인덱싱 완료 시)
   */
  removePending(filePath) {
    this.pendingFiles.delete(filePath);
  }

  /**
   * 감시 폴더 변경
   */
  updateFolder(newFolderPath) {
    if (this.enabled) {
      this.start(newFolderPath);
    } else {
      this.folderPath = newFolderPath;
      this.watchPath = newFolderPath;
    }
  }

  _emitError(msg) {
    console.error("[watcher] " + msg);
    if (this.onError) {
      this.onError(msg);
    }
  }
}

module.exports = { FolderWatcher };
