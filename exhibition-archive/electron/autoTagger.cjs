/**
 * Auto-Tagger — extractedText + entity 추출 결과를 기반으로 자동 태그 생성
 *
 * [신규 2026-04-05]
 * - extractedText에서 키워드 추출 → productTags 자동 생성
 * - entity 기반 태그 (company, event, booth 등)
 * - OCR 품질 점수 계산
 */

/** 제품/기술 키워드 사전 */
const PRODUCT_KEYWORDS = [
  // AI / IT
  "AI", "ML", "LLM", "인공지능", "머신러닝", "딥러닝", "자연어", "NLP",
  "컴퓨터비전", "CV", "객체인식", "음성인식", "챗봇", "생성형AI", "GPT", "Gemini", "Claude",
  "클라우드", "AWS", "Azure", "GCP", "서버리스", "마이크로서비스",
  "보안", "암호화", "침입탐지", "SIEM", ".Zero Trust",
  "데이터", "빅데이터", "데이터분석", "BI", "대시보드", "시각화",
  "IoT", "엣지컴퓨팅", "M2M", "센서", "피지컬컴퓨팅",
  "로봇", "자율주행", "드론", "AGV", "AMR",
  "반도체", "CPU", "GPU", "FPGA", "ASIC", "파운드리",
  "디스플레이", "OLED", "LCD", "MiniLED", "MicroLED", "투명디스플레이",
  "자동차", "EV", "전기차", "자율주행차", "V2X", "카네비",
  "의료", "메디컬", "헬스케어", "원격진료", "의료AI", "바이오",
  "제조", "스마트팩토리", "MES", "ERP", "DCS", "SCADA", "디지털트윈",
  "에너지", "태양광", "풍력", "ESS", "스마트그리드", "수소",
  "소재", "나노소재", "복합소재", "친환경소재", "자동차부품",
  // 기술
  "5G", "6G", "WiFi", "BLE", "LoRa", "NB-IoT", "위성통신",
  "블록체인", " криптовалюта", "NFT", "DeFi", "스마트컨트랙트",
  "AR", "VR", "MR", "XR", "메타버스", "디지털트윈",
  "양자컴퓨팅", "양자암호", "퀀텀",
  "핀테크", "블론테크", "인슈어테크", "레그테크",
];

/** 기술 카테고리 키워드 그룹 */
const CATEGORY_KEYWORDS = {
  AI_IT: ["AI", "ML", "LLM", "인공지능", "머신러닝", "딥러닝", "자연어", "NLP", "컴퓨터비전", "생성형AI", "GPT", "챗봇"],
  cloud: ["클라우드", "AWS", "Azure", "GCP", "서버리스", "마이크로서비스", "도커", "쿠버네티스", "K8s"],
  semiconductor: ["반도체", "CPU", "GPU", "FPGA", "ASIC", "파운드리", "팹", "웨이퍼"],
  automotive: ["자동차", "EV", "전기차", "자율주행차", "V2X", "카네비", "ADAS", "운전자 보조"],
  display: ["디스플레이", "OLED", "LCD", "MiniLED", "MicroLED", "투명디스플레이", "패널", "화면"],
  healthcare: ["의료", "메디컬", "헬스케어", "원격진료", "의료AI", "바이오", "펫텍", "인슈어테크"],
  manufacturing: ["제조", "스마트팩토리", "MES", "ERP", "DCS", "SCADA", "디지털트윈", "생산관리"],
  energy: ["에너지", "태양광", "풍력", "ESS", "스마트그리드", "수소", "연료전지", "친환경"],
  robotics: ["로봇", "자율주행", "드론", "AGV", "AMR", "산업로봇", "서비스로봇", "협동로봇"],
  network: ["5G", "6G", "WiFi", "BLE", "LoRa", "NB-IoT", "위성통신", "통신모듈"],
};

/**
 * Unique 배열 반환
 */
function unique(arr) {
  return [...new Set(arr.filter(Boolean))];
}

/**
 * 키워드 사전 매칭 → 태그 배열 반환
 */
function matchProductTags(text) {
  const found = new Set();
  const upper = text.toUpperCase();
  const lower = text.toLowerCase();

  for (const kw of PRODUCT_KEYWORDS) {
    if (upper.includes(kw.toUpperCase()) || lower.includes(kw.toLowerCase())) {
      found.add(kw);
    }
  }
  return [...found];
}

/**
 * 카테고리 키워드 그룹 매칭 → 상위 카테고리 태그 반환
 */
function matchCategoryTags(text) {
  const found = [];
  const upper = text.toUpperCase();
  const lower = text.toLowerCase();

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      if (upper.includes(kw.toUpperCase()) || lower.includes(kw.toLowerCase())) {
        found.push(category);
        break;
      }
    }
  }
  return [...new Set(found)];
}

/**
 * OCR 품질 점수 계산 (0-100)
 * - 텍스트 길이 (너무 짧으면 품질 낮음)
 * - 한국어 비율 (명함이면 한국어 높아야 함)
 * - 특수문자 비율 (레이아웃 정보가 많을 수 있음)
 * - Booth/전화번호 등 패턴 매칭 수 (구조화된 정보가 많을수록 품질 높음)
 */
function calculateQualityScore(extractedText, entities) {
  if (!extractedText || !extractedText.trim()) return 0;

  let score = 50; // 기본 점수

  // 길이 점수 (50자 이상이면 완전, 이하면 감점)
  const len = extractedText.trim().length;
  if (len > 100) score += 15;
  else if (len > 50) score += 10;
  else if (len < 20) score -= 20;
  else if (len < 10) score -= 30;

  // 한국어 비율 (0.3 이상이면 한국어 문서)
  const koreanChars = (extractedText.match(/[가-힣]/g) || []).length;
  const totalChars = extractedText.replace(/\s/g, "").length;
  const koreanRatio = totalChars > 0 ? koreanChars / totalChars : 0;
  if (koreanRatio > 0.5) score += 15;
  else if (koreanRatio > 0.2) score += 8;
  else if (koreanRatio < 0.05 && totalChars > 20) score -= 10; // 한국어 문서인데 영어만 있는 경우

  // 구조화 정보 점수 (booth, 전화번호, 이메일 등)
  const structuredCount =
    (entities.boothNumbers?.length || 0) +
    (entities.phoneNumbers?.length || 0) +
    (entities.emails?.length || 0) +
    (entities.companyNames?.length || 0);
  if (structuredCount >= 3) score += 15;
  else if (structuredCount >= 1) score += 8;

  // 부호/숫자 비율 (전화번호, Booth 등 정보가 많으면 품질 높음)
  const digitCount = (extractedText.match(/\d/g) || []).length;
  const digitRatio = totalChars > 0 ? digitCount / totalChars : 0;
  if (digitRatio > 0.1 && digitRatio < 0.5) score += 10; // 적절한 숫자 비율

  // 정규화
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * 메인 자동 태그 생성 함수
 */
function generateAutoTags(extractedText, entities) {
  const tags = new Set();

  // 1. entity 기반 태그
  if (entities.boothNumbers?.length > 0) {
    for (const booth of entities.boothNumbers) {
      tags.add(`booth:${booth}`);
    }
  }
  if (entities.emails?.length > 0) tags.add("has:email");
  if (entities.phoneNumbers?.length > 0) tags.add("has:phone");
  if (entities.companyNames?.length > 0) tags.add("has:company");
  if (entities.personNames?.length > 0) tags.add("has:person");
  if (entities.eventNames?.length > 0) tags.add("has:event");

  // 2. 카테고리 태그
  const categoryTags = matchCategoryTags(extractedText);
  for (const cat of categoryTags) {
    tags.add(`category:${cat}`);
  }

  // 3. 제품/기술 태그
  const productTags = matchProductTags(extractedText);
  for (const pt of productTags.slice(0, 10)) { // 최대 10개
    tags.add(`tech:${pt}`);
  }

  // 4. 언어 태그
  if (entities.language === "ko") tags.add("lang:ko");
  else if (entities.language === "en") tags.add("lang:en");
  else if (entities.language === "mixed") tags.add("lang:mixed");

  return [...tags].sort();
}

module.exports = { generateAutoTags, calculateQualityScore };
