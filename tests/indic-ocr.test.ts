/* Bangla stored wrongly in a PDF (Word with Vrinda): told apart from Bangla stored right, so only such pages are read
   by eye. */
import { describe, it, expect } from 'vitest';
import { brokenIndic, ocrLangOf } from '../src/text/indic-ocr';

describe('Indic text a PDF stores wrongly', () => {
  it('is found by the signs standing where no letter is', () => {
    expect(brokenIndic(['ভিসা পাওয়ার পরর আমারের সবার মাথায় যে ভিন্তা ঘুরপাক খায়', 'বাসা খুুঁরজ পাওয়া। এইবার আভস কানাডারত বাসা িাড়া যনওয়ার প্রকাররিরে।', 'অবেেই বাসা িাড়া যনওয়ার আরগ্ একটা িািুে য়াে ভিউ কররবন'])).toBe(true);
  });
  it('Bangla stored right, English and Hindi stored right are left as they are', () => {
    expect(brokenIndic(['ভিসা পাওয়ার পরে আমাদের সবার মাথায় যে চিন্তা ঘুরপাক খায়', 'বাসা খুঁজে পাওয়া। এইবার আসি কানাডাতে বাসা ভাড়া নেওয়ার প্রকারভেদে।'])).toBe(false);
    expect(brokenIndic(['Hello world, this is English.'])).toBe(false);
    expect(brokenIndic(['नमस्ते, आप कैसे हैं? मैं ठीक हूँ।'])).toBe(false);
  });
  it('a primer\'s list of vowel signs, an emoji and two typos are not taken for a broken page', () => {
    expect(brokenIndic(['স্বরচিহ্ন: া ি', 'ভালো ‼️ খুব ভালো', 'কিতাব ংং আর'])).toBe(false);
  });
  it('the OCR language goes by the script', () => {
    expect(ocrLangOf('বাংলা')).toBe('ben'); expect(ocrLangOf('हिन्दी PDF')).toBe('hin+eng'); expect(ocrLangOf('English')).toBe(null);
    /* (Hindi with a name that has Marathi's letter; Marathi; a Marathi line without it, on a page that has it) */
    expect(ocrLangOf('शेळके जी दिल्ली में रहते हैं')).toBe('hin'); expect(ocrLangOf('मुले शाळेत आहेत')).toBe('mar'); expect(ocrLangOf('तो घरी आला', 'मुले शाळेत आहेत')).toBe('mar');
  });
});
