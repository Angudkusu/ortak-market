# Ortak market

İki kişinin birlikte kullandığı alışveriş listesi, bütçe ve harcama uygulaması. Android telefona kurulur (PWA) ve internetsiz de açılır.

| Dosya | Görev |
|---|---|
| `index.html` | Uygulamanın ekranları ve mantığı |
| `platform.js` | Google ile giriş, davet, ortak kayıt (Firestore), fotoğraf okuma (Gemini) |
| `config.js` | Firebase web yapılandırması (gizli değildir) |
| `firestore.rules` | Verileri yalnızca listenin iki üyesine açan kurallar |
| `sw.js`, `manifest.webmanifest`, `icons/` | Telefona kurulum ve çevrimdışı açılış |
| `vendor/` | Firebase web kitaplığı 13.5.1 (Apache-2.0) |

## Kurulum
1. Firebase'de ücretsiz bir proje açın; Authentication içinde Google girişini, ardından Firestore'u etkinleştirin.
2. `firestore.rules` içeriğini Firestore > Rules bölümüne yapıştırıp yayınlayın.
3. Web uygulaması ekleyip verilen yapılandırmayı `config.js` içine yazın.
4. Authentication > Settings > Authorized domains listesine yayın adresini ekleyin.
5. Uygulamada Ayarlar'dan Gemini anahtarını girin. Anahtarı bu depoya koymayın.

Her yeni sürümde `sw.js` içindeki `VERSION` artırılır.
