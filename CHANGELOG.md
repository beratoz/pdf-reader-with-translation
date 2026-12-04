# Değişiklikler / Changelog

Her sürüm [GitHub Releases](https://github.com/beratoz/pdf-reader-with-translation/releases) sayfasında kurulum dosyalarıyla birlikte durur.
Bir sürümde sorun olursa önceki sürümün kurulum dosyasını kurarak geri dönebilirsiniz; ayarlarınız ve kaldığınız yerler silinmez.
Koda geri dönmek için: `git checkout vX.Y.Z`.

## [0.2.0] - 2026-12-04

### Yeni
- **Sekmeler:** Birden çok belge Chrome'daki gibi sekmelerde açılır.
  - Sekmeler fareyle sürüklenerek sıralanır, orta tıkla kapanır, sağ tık menüsünden sabitlenir.
  - Sağ tık menüsü: Sabitle, Klasörde göster, Kapat, Diğer sekmeleri kapat, Sağdaki sekmeleri kapat.
  - Kısayollar: `Ctrl+W` kapat, `Ctrl+Shift+T` kapatılanı eski yerine geri aç, `Ctrl+Tab` / `Ctrl+Shift+Tab` geçiş, `Ctrl+1…9` sekmeye git, `Ctrl+N` ana sayfa.
  - Her sekme kendi sayfasını, yakınlaştırmasını ve kaydırma konumunu korur; son kullanılan 6 sekme arasında geçiş anında olur.
  - Uygulama kapanıp açılınca sekmeler geri gelir.
- **Sürükle-bırak:** PDF / Markdown dosyaları pencereye bırakılınca yeni sekmede açılır; bırakılan klasör kütüphaneye eklenir.
- **Kolay indirme:** README'deki bağlantı her zaman en son sürümü indirir (`PDF-Okuyucu-Kurulum.exe`, `PDF-Okuyucu-Tasinabilir.exe`).

### Düzeltme
- Zaten taranan bir klasörün alt klasörü eklenince dosyalar iki kez listelenmiyor; üst klasör eklenince içindeki eski kayıtlar birleştiriliyor.

### Güvenlik
- Push öncesi anahtar taraması, `npm install` ile otomatik açılan kancalar, CI'da tüm geçmişin taranması.
- Arayüzün dosya erişimi yalnızca resim dosyalarıyla sınırlandı.

## [0.1.0] - 2026-11-27

### Yeni
- İlk sürüm: klasör kütüphanesi, kaldığı yeri hatırlama, favoriler, seçerek çeviri (DeepL, Gemini, Gemma ve eklenebilir sağlayıcılar), PDF üzerine çizim, temalar.
- Türkçe kurulum dosyası (yönetici izni istemez) ve kurulumsuz exe.
