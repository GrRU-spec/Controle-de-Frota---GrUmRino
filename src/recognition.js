const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs';
const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

let pdfjsPromise;
let tesseractPromise;
let ocrWorkerPromise;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractPromise) tesseractPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TESSERACT_URL;
    script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Não foi possível iniciar o OCR.'));
    script.onerror = () => reject(new Error('Não foi possível carregar o OCR. Verifique a conexão e tente de novo.'));
    document.head.append(script);
  });
  return tesseractPromise;
}

function loadPdfJs() {
  if (!pdfjsPromise) pdfjsPromise = import(PDFJS_URL).then(pdfjs => {
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    return pdfjs;
  });
  return pdfjsPromise;
}

async function getOcrWorker(onProgress) {
  const Tesseract = await loadTesseract();
  if (!ocrWorkerPromise) {
    onProgress('Carregando OCR rápido…');
    ocrWorkerPromise = Tesseract.createWorker('por', 1, {
      langPath: 'https://tessdata.projectnaptha.com/4.0.0_fast',
      gzip: false,
    }).catch(error => { ocrWorkerPromise = null; throw error; });
  }
  return ocrWorkerPromise;
}

async function recognizeImage(image, worker, onProgress) {
  const result = await worker.recognize(image, {}, ({ status, progress }) => {
    if (status === 'recognizing text') onProgress(`Lendo documento: ${Math.round(progress * 100)}%`);
  });
  return result.data.text || '';
}

function normalize(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

function fieldValue(lines, labelPattern) {
  const nextLabel = /\s+(?=(?:RENAVAM|PLACA|ANO(?:\s|\/)|COR|MARCA(?:\s|\/)|MODELO(?:\s|\/)|ESPECIE|CATEGORIA|PROPRIETARIO|NOME(?:\s|\/)|CHASSI|MOTOR|COMBUSTIVEL|UF)\b)/i;
  for (let i = 0; i < lines.length; i++) {
    const line = normalize(lines[i]);
    const match = line.match(labelPattern);
    if (!match) continue;
    const rest = line.slice(match.index + match[0].length).replace(/^[\s:;|./-]+/, '').trim().split(nextLabel)[0].trim();
    if (rest && !/^(RENAVAM|PLACA|ANO|COR|MARCA|ESPECIE|CATEGORIA|PROPRIETARIO|NOME|CHASSI|MOTOR)\b/.test(rest)) return rest;
    for (let j = i + 1; j < Math.min(i + 4, lines.length); j++) {
      const next = normalize(lines[j]).replace(/^[\s:;|./-]+/, '').trim();
      if (next && !/^(RENAVAM|PLACA|ANO|COR|MARCA|ESPECIE|CATEGORIA|PROPRIETARIO|NOME|CHASSI|MOTOR)\b/.test(next)) return next.split(nextLabel)[0].trim();
    }
  }
  return '';
}
export function parseVehicleDocument(text) {
  const normalized = normalize(text);
  const lines = String(text || '').split(/[\r\n]+/).map(line => line.trim()).filter(Boolean);
  const result = {};
  const plate = normalized.match(/\b[A-Z]{3}[- ]?\d[A-Z0-9]\d{2}\b|\b[A-Z]{3}[- ]?\d{4}\b/);
  if (plate) result.plate = plate[0].replace(/[- ]/g, '');

  const model = fieldValue(lines, /^\s*(?:MARCA\s*\/?\s*MODELO(?:\s*\/?\s*VERSAO)?|MODELO)\b/);
  if (model && model.length > 3) result.model = model;
  const color = fieldValue(lines, /^\s*(?:COR\s+PREDOMINANTE|COR)\b/);
  if (color && color.length < 35) result.color = color;
  const description = fieldValue(lines, /^\s*(?:ESPECIE\s*\/?\s*TIPO|TIPO\s+DO\s+VEICULO)\b/);
  if (description && description.length < 90) result.description = description;

  const yearPair = normalized.match(/\b((?:19|20)\d{2})\s*[/ ]\s*((?:19|20)\d{2})\b/);
  if (yearPair) {
    result.manufactureYear = yearPair[1];
    result.modelYear = yearPair[2];
  } else {
    const manufactureYear = fieldValue(lines, /ANO\s+DE?\s*FABRICACAO\b|FABRICACAO\b/).match(/\b(?:19|20)\d{2}\b/);
    const modelYear = fieldValue(lines, /ANO\s+MODELO\b|MODELO\s+ANO\b/).match(/\b(?:19|20)\d{2}\b/);
    if (manufactureYear) result.manufactureYear = manufactureYear[0];
    if (modelYear) result.modelYear = modelYear[0];
  }
  if (/CAMINHAO|ONIBUS|MICROONIBUS|AUTOMOVEL|UTILITARIO|MOTOCICLETA|TRATOR/.test(normalized)) result.kind = 'Veículo';
  const owner = fieldValue(lines, /NOME\s*\/?\s*PROPRIETARIO\b|PROPRIETARIO\b/);
  if (owner && owner.length < 100) result.registration = owner;
  return result;
}

export async function readVehicleDocument(file, onProgress = () => {}) {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  let text = '';
  if (isPdf) {
    onProgress('Lendo texto do PDF…');
    const pdfjs = await loadPdfJs();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 5); pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      text += `${content.items.map(item => item.str).join(' ')}\n`;
    }
    const textFields = parseVehicleDocument(text);
    if (Object.keys(textFields).length < 3) {
      const pageLimit = Math.min(pdf.numPages, 2);
      const worker = await getOcrWorker(onProgress);
      let ocrText = '';
      let bestText = text;
      let bestCount = Object.keys(textFields).length;
      for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber++) {
        onProgress('Leitura rápida da página ' + pageNumber + ' de ' + pageLimit + '…');
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1.65 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        ocrText += (await recognizeImage(canvas, worker, onProgress)) + '\n';
        const ocrCount = Object.keys(parseVehicleDocument(ocrText)).length;
        if (ocrCount > bestCount) { bestText = ocrText; bestCount = ocrCount; }
        if (bestCount >= 3) break;
      }
      text = bestText;
    }
  } else {
    onProgress('Preparando leitura da foto…');
    const worker = await getOcrWorker(onProgress);
    let image = file;
    if (window.createImageBitmap) {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      image = canvas;
    }
    text = await recognizeImage(image, worker, onProgress);
  }
  const fields = parseVehicleDocument(text);
  if (!Object.keys(fields).length) throw new Error('O arquivo foi lido, mas não consegui reconhecer os campos do veículo. Tente uma foto mais nítida, reta e aproximada do documento.');
  onProgress(`Leitura concluída: ${Object.keys(fields).length} campo(s) encontrado(s).`);
  return fields;
}
