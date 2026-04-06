/**
 * Entity Extractor — exhibition archive 자료에서 구조화된 Entity를 자동 추출
 *
 * [변경 2026-04-05] 기존: 폴더명 기반 카테고리만
 *                   신규: 텍스트에서 자동 Entity 추출 (eventName, companyName, boothNumber, persons)
 *
 * 사용 라이브러리: 없음 (정규식 + 사전 매칭만 사용, 설치 불필요)
 */

/** 한국어 사업자명 패턴 */
const COMPANY_PATTERNS = [
  /(?:주식회사|주|有限|유한|合資|합자)\s*([^\s,]{2,30})/g,
  /(?:Corp\.|Inc\.|Ltd\.|Co\.|Korea|Japan|USA|Singapore|Hongkong|GmbH|AG)\b/gi,
  /([가-힣]{2,10})(?:주식회사|주| Corp| Inc| Ltd)?/g,
];

/** booth 번호 패턴 */
const BOOTH_PATTERNS = [
  /부스\s*[번№#]?\s*([A-Z0-9][A-Z0-9-]{0,15})/gi,
  /BOOTH\s*[#.№]?\s*([A-Z0-9][A-Z0-9-]{0,15})/gi,
  / booth\s*([A-Z0-9-]{1,20})/gi,
  /([A-Z]?\d{1,3}[-/]\d{1,3}[A-Z]?)/g, // A-12, 1-3B
  /(?<![가-힣])B(\d{1,3})\b/g, // B12
];

/** 한국어 전시/박람회/컨퍼런스 패턴 */
const EVENT_PATTERNS = [
  /((?:202[0-9]|203[0-9])\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일)/g,
  /((?:202[0-9]|203[0-9])\s*년\s*\d{1,2}\s*월)/g,
  /((?:202[0-9]|203[0-9])년)/g,
  /((?:스마트|국제|세계|한국|서울|부산|대구|인천|광주|대전)\s*(?:박람회|전시|엑스포|페어|컨퍼런스|박람|엑스포))/gi,
  /((?:IT|AI|로봇|자율주행|반도체|디스플레이|자동차|의료|바이오|핀테크|제조|공장)\s*(?:박람회|전시|엑스포|페어))/gi,
  /((?:CES|IFA|COMPUTEX|MWC| Automate)\b)/gi,
];

/** 이메일 패턴 */
const EMAIL_PATTERN = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

/** 전화번호 패턴 (한국) */
const PHONE_PATTERNS = [
  /(?:전화|TEL|Phone|T\.?|Теl)[.\s:]*(\d{2,4}[-.\s]?\d{3,4}[-.\s]?\d{4})/gi,
  /(\d{2,3}[-.\s]?\d{3,4}[-.\s]?\d{4})/g,
  /(?:휴대폰|HP|Mobile|P)[.\s:]*(\d{3}[-.\s]?\d{3,4}[-.\s]?\d{4})/gi,
];

/**Fax 패턴*/
const FAX_PATTERNS = [
  /(?:Fax|FAX|팩스)[.\s:]*(\d{2,4}[-.\s]?\d{3,4}[-.\s]?\d{4})/gi,
];

/** 주소 패턴 */
const ADDRESS_PATTERNS = [
  /(?:주소|Address|서울|부산|대구|인천|광주|대전|경기도|충청|경상|전라|강원)[.,\s]+([가-힣\s\d\-동리가로]{5,60})/gi,
  /([가-힣]+(?:시|군|구)\s+[가-힣]+(?:구|군|동|리|면)\s+[가-힣\d\s\-]{3,30})/g,
];

/**
 * Unique 배열 반환 (중복 제거)
 */
function unique(arr) {
  return [...new Set(arr.filter(Boolean))];
}

/**
 * 텍스트에서 이메일 추출
 */
function extractEmails(text) {
  const matches = text.match(EMAIL_PATTERN) || [];
  return unique(matches.map((e) => e.toLowerCase()));
}

/**
 * 텍스트에서 전화번호 추출
 */
function extractPhones(text) {
  const results = [];
  for (const pattern of PHONE_PATTERNS) {
    const matches = text.match(pattern) || [];
    for (const m of matches) {
      const cleaned = m.replace(/[^0-9]/g, "");
      if (cleaned.length >= 9 && cleaned.length <= 12) {
        results.push(m.trim());
      }
    }
  }
  return unique(results);
}

/**
 * Booth 번호 추출
 */
function extractBoothNumbers(text) {
  const results = [];
  for (const pattern of BOOTH_PATTERNS) {
    const matches = text.match(pattern) || [];
    for (const m of matches) {
      const cleaned = m.replace(/[^A-Z0-9\-]/gi, "").trim();
      if (cleaned.length >= 1 && cleaned.length <= 15) {
        results.push(cleaned.toUpperCase());
      }
    }
  }
  return unique(results);
}

/**
 * 행사명 추출
 */
function extractEventNames(text) {
  const results = [];
  for (const pattern of EVENT_PATTERNS) {
    const matches = text.match(pattern) || [];
    for (const m of matches) {
      const cleaned = m.trim();
      if (cleaned.length >= 4 && cleaned.length <= 50) {
        results.push(cleaned);
      }
    }
  }
  return unique(results);
}

/**
 * 회사명 추출 (간이)
 * TODO: 더 정확한 NLP 기반 추출 필요 시 사전을 사용
 */
function extractCompanyNames(text) {
  const results = [];
  // 한국어 주식회사 패턴
  const corpMatches = text.match(/(?:주식회사|주|有限|유한)\s*([^\s,]{2,30})/g) || [];
  for (const m of corpMatches) {
    const cleaned = m.replace(/^(?:주식회사|주|有限|유한)\s*/, "").trim();
    if (cleaned.length >= 2) results.push(cleaned);
  }
  return unique(results);
}

/**
 * 담당자명 추출 (간이 — 명함 구조에서 이름 위치 추정)
 */
function extractPersonNames(text) {
  const results = [];
  // "이름" 앞뒤 패턴 (명함 스타일)
  const namePatterns = [
    /(?:담당|대표|팀장|과장|대리|사원|매니저|Director|Manager|CEO|CTO|CFO|President|Vice)\s*[.:\s]*([가-힣]{2,6})/gi,
    /(?:이름|Name)[:\s]*([가-힣]{2,6})/gi,
    /^([가-힣]{2,4})$/gm, // 한 줄에 한글姓名만 있는 경우
  ];
  for (const pattern of namePatterns) {
    const matches = text.match(pattern) || [];
    for (const m of matches) {
      const cleaned = m.replace(/^(?:담당|대표|팀장|과장|대리|사원|매니저|Director|Manager|CEO|CTO|CFO|PRESIDENT|VICE|이름|Name)[:.\s]*/, "").trim();
      if (cleaned.length >= 2 && cleaned.length <= 6) {
        results.push(cleaned);
      }
    }
  }
  return unique(results);
}

/**
 * 메인 추출 함수 — extractedText에서 모든 entity 추출
 */
function extractEntities(extractedText) {
  if (!extractedText || !extractedText.trim()) {
    return {
      eventNames: [],
      companyNames: [],
      boothNumbers: [],
      emails: [],
      phoneNumbers: [],
      faxNumbers: [],
      addresses: [],
      personNames: [],
      language: "unknown",
    };
  }

  const eventNames = extractEventNames(extractedText);
  const companyNames = extractCompanyNames(extractedText);
  const boothNumbers = extractBoothNumbers(extractedText);
  const emails = extractEmails(extractedText);
  const phoneNumbers = extractPhones(extractedText);
  const faxNumbers = [];
  const addresses = [];
  const personNames = extractPersonNames(extractedText);

  // 언어 감지 (한글 비율)
  const koreanChars = (extractedText.match(/[가-힣]/g) || []).length;
  const totalChars = extractedText.replace(/\s/g, "").length;
  const koreanRatio = totalChars > 0 ? koreanChars / totalChars : 0;
  const language = koreanRatio > 0.3 ? "ko" : koreanRatio > 0.1 ? "mixed" : "en";

  return {
    eventNames,
    companyNames,
    boothNumbers,
    emails,
    phoneNumbers,
    faxNumbers,
    addresses,
    personNames,
    language,
  };
}

module.exports = { extractEntities };
