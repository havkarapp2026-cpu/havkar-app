# Public PEC trust anchors

These files are public CA certificates downloaded from the official AgID page:

https://www.agid.gov.it/it/piattaforme/posta-elettronica-certificata/certificati-gestori-pec-siti-web

- `agid-ca1.pem` — AgID CA1, SHA-256 `79:0E:C4:28:50:4A:61:F2:73:E4:FC:F7:FF:D4:D5:69:91:ED:C0:2D:44:02:FB:BD:89:14:E1:49:FA:27:8C:1D`
- `actalis-authentication-root.pem` — Actalis Authentication Root CA, SHA-256 `55:92:60:84:EC:96:3A:64:B9:6E:2A:BE:01:CE:0B:A8:6A:64:FB:FE:BC:C7:AA:B5:AF:C1:55:B3:7F:D7:60:66`
- `agid-ca-smime-rsa-2026.pem` — AgID CA SMIME RSA 2026, SHA-256 `78:A9:F2:A7:47:C8:4E:A5:79:DB:70:74:E4:EA:29:EB:14:1B:CB:F9:1B:2D:1E:CA:10:B6:60:5C:69:0C:ED:80`
- `actalis-smime-rsa-root-ca-2025.pem` — Actalis SMIME RSA Root CA 2025, SHA-256 `F1:B7:C8:A8:F4:47:B3:95:78:6E:32:5A:F0:A7:57:12:03:F3:81:24:00:FF:19:05:FC:A7:72:6B:85:8F:C4:4A`

They are not private keys. They anchor PEC gestore certificates. They are not the current SdI XAdES receipt-signing trust chain.
