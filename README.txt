GitHub Pages: index.html ve assets klasörünü depo köküne yükleyin. assets/yks-background.mp4 mevcut arka plan videosudur. Ana puan kodu değiştirilmedi.

Video ekleme düğmesi videoyu sadece o tarayıcıda IndexedDB'ye kaydeder; diğer ziyaretçilere otomatik yayınlamaz. Ortak galeri için MP4/WebM dosyalarını assets/videos/ klasörüne yükleyin ve assets/edits.json dosyasına aşağıdaki gibi kayıt ekleyin:
[
 {"title":"Edit 1","description":"İlk editim","src":"assets/videos/edit1.mp4","filename":"edit1.mp4"}
]
Her kayıt arasına virgül koyun. GitHub'a commit ettikten sonra ziyaretçiler izleyip indirebilir. Ortak videoları düzenlemek/silmek için JSON kaydını güncelleyin; dosyayı da GitHub'dan yönetin. Büyük dosyalar için GitHub web yükleme sınırı 25 MiB olabilir. Bu sürüm canlı backend yüklemesi içermez.
