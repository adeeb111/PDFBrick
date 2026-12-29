Small made-up PDFs locked for certificate holders, for tests/cert-unlock.test.ts. Two pages ("Garden plan page 1", "... 2"),
a title, a note with odd bytes, and an attached text file. No real people, documents or keys; never trust the certificates.

Made with pyHanko 0.38.2 (PdfFileWriter.encrypt_pubkey), a program with no part in PDFBrick, for ../sign/signer.crt; its
key is in ../sign/signer-aes.p12. All passwords: test-only.
- rc4-*, aes128*, aes256*: the cipher. s4: envelopes in the lock itself; the others are s5, with crypt filters.
  packed: with object streams and a cross-reference stream; the others have neither.
- *-open-metadata: encrypt_metadata=False. aes256-no-changes: without the permissions to modify or change the lock.
- aes256-three-readers: one envelope for an elliptic-curve certificate (../sign/ec.crt), other.p12 and the signer.
- aes256-two-envelopes: one for other.p12 (everything allowed), one for the signer (no changes).
- attachment-only: only the attached file is locked (EFF).
- envelope-*: the envelopes come from "openssl cms -encrypt" with that content cipher (stream: indefinite-length form).
- Not supported, to test the refusal: aesgcm, aes256-oaep, envelope-camellia.
- other.p12: a second self-signed certificate made with openssl.
