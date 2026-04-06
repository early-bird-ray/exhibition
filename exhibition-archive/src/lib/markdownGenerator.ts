/**
 * Generates a Markdown document from a MaterialRecord.
 */

interface MaterialLike {
  fileName: string;
  filePath: string;
  relativePath: string;
  category: string;
  materialType: string;
  extractedText: string;
  fileSize: number;
  fileModified: string;
  ocrDone: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  relevanceScore?: number;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

function materialTypeLabel(type: string): string {
  const map: Record<string, string> = {
    image: "이미지",
    pdf: "PDF",
    business_card: "명함",
    brochure: "브로슈어",
    memo: "메모",
    unknown: "기타",
  };
  return map[type] || type;
}

export function generateMarkdown(material: MaterialLike): string {
  const lines: string[] = [];

  // Title
  lines.push(`# ${material.fileName}`);
  lines.push("");

  // Metadata table
  lines.push("## 기본 정보");
  lines.push("");
  lines.push("| 항목 | 내용 |");
  lines.push("|------|------|");
  lines.push(`| **파일명** | ${material.fileName} |`);
  lines.push(`| **경로** | \`${material.relativePath || material.filePath}\` |`);
  lines.push(`| **유형** | ${materialTypeLabel(material.materialType)} |`);
  lines.push(`| **분류** | ${material.category || "—"} |`);
  lines.push(`| **파일 크기** | ${formatFileSize(material.fileSize)} |`);
  lines.push(`| **OCR 처리** | ${material.ocrDone ? "완료" : "미완료"} |`);
  lines.push(`| **생성일** | ${material.createdAt.slice(0, 16).replace("T", " ")} |`);
  lines.push(`| **수정일** | ${material.updatedAt.slice(0, 16).replace("T", " ")} |`);

  if (material.relevanceScore !== undefined) {
    lines.push(`| **관련도** | ${Math.round(material.relevanceScore * 100)}% |`);
  }

  lines.push("");

  // Tags
  if (material.tags.length > 0) {
    lines.push("## 태그");
    lines.push("");
    lines.push(material.tags.map((t) => `\`${t}\``).join("  "));
    lines.push("");
  }

  // Extracted text
  lines.push("## 추출 텍스트");
  lines.push("");
  if (material.extractedText && material.extractedText.trim()) {
    lines.push("```");
    lines.push(material.extractedText);
    lines.push("```");
  } else {
    lines.push("*추출된 텍스트가 없습니다.*");
  }
  lines.push("");

  // Footer
  lines.push("---");
  lines.push(`> 전시 자료 아카이브 — ${material.createdAt.slice(0, 10)}`);
  lines.push("");

  return lines.join("\n");
}
