# Public PEC trust anchors

These files are public CA certificates downloaded from the official AgID page:

https://www.agid.gov.it/it/piattaforme/posta-elettronica-certificata/certificati-gestori-pec-siti-web.html

- `agid-ca1.pem` — AgID CA1, SHA-256 `79:0E:C4:28:50:4A:61:F2:73:E4:FC:F7:FF:D4:D5:69:91:ED:C0:2D:44:02:FB:BD:89:14:E1:49:FA:27:8C:1D`
- `actalis-authentication-root.pem` — Actalis Authentication Root CA, SHA-256 `55:92:60:84:EC:96:3A:64:B9:6E:2A:BE:01:CE:0B:A8:6A:64:FB:FE:BC:C7:AA:B5:AF:C1:55:B3:7F:D7:60:66`

They are not private keys. They anchor PEC gestore certificates. They are not the current SdI XAdES receipt-signing trust chain.
