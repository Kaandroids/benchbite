import type { Messages } from './en';

export const tr: Messages = {
  meta: {
    title: 'Benchbite: antrenman ve beslenme tek uygulamada',
    description:
      'Antrenman ve beslenme tek uygulamada; sana göre hazırlanan bir plan ve konuşabileceğin bir koçla.',
  },
  language: 'Dil',
  hero: {
    title: ['Kaldır.', 'Ye.', 'Planda kal.'],
    text: 'Antrenman ve beslenme tek uygulamada; planını sadece göstermeyen, seninle birlikte değiştiren bir koçla.',
    soon: 'iOS ve Android için yakında',
    greeting: 'Merhaba, ben Bite.',
    promise: 'Planını seninle şekillendiririm.',
    biteAlt: 'Bite, mutlu yüzlü, ısırılmış beyaz bir tabak',
  },
  day: {
    label: 'Bite ile bir gün',
    plan: {
      nav: 'Plan',
      title: 'Bite planını sadece okumaz. Yazılmasına da yardım eder.',
      text: 'Vaktin mi az, salondan uzakta mısın? Bite yeni antrenmanlar, farklı ekipmana göre alternatifler ve yeni hedefler önerir. Sen tek dokunuşla onaylarsın, plan da uyum sağlar.',
      chips: ['Yeni antrenmanlar', 'Farklı ekipman', 'Yeni hedefler'],
      you: 'Bu hafta sadece dambıl var ve günde 30 dakikam.',
      bite: 'O zaman haftanı değiştirelim. Önerim şu:',
      cardTitle: 'Dambılla üst vücut',
      cardMeta: '5 egzersiz · yaklaşık 30 dk',
      cardAdd: 'Planıma ekle',
      cardEdit: 'Düzenle',
    },
    breakfast: {
      nav: 'Kahvaltı',
      title: 'Kahve soğumadan kahvaltı kaydedilir.',
      text: 'Geniş bir besin kütüphanesi, kendi besin ve tariflerin, kilona göre değişen hedefler.',
      alt: 'Günün öğünleri, makrolar ve su',
    },
    lunch: {
      nav: 'Öğle',
      title: '“Üç yumurta ve tost.” Gerisi Bite’ta.',
      text: 'Bir öğünü anlat veya fotoğrafını gönder; tek dokunuşla ekleyeceğin bir kart hazırlansın. Kararı sen verirsin.',
      alt: 'Anlatılan bir öğle yemeğini karta dönüştüren Bite sohbeti',
    },
    workout: {
      nav: 'Antrenman',
      title: 'Geçen sefer: 77,5 kg × 11. Geç bakalım.',
      text: 'Çalıştırdığı kasları gösteren yaklaşık 870 egzersiz, her setin yanında geçen seferki setler, dinlenme sayacı ve egzersiz başına rekorlar.',
      alt: 'Setler ve dinlenme sayacıyla devam eden bir antrenman',
    },
    progress: {
      nav: 'İlerleme',
      title: 'Seri tamam. Yarın görüşürüz.',
      text: 'Zaman içindeki kilon, aylık özetler ve zor günler için seri dondurma hakları.',
      alt: 'Üç aylık kilo grafiği ve geçen ayın özeti',
    },
  },
  notFound: {
    title: 'Sayfa bulunamadı',
    heading: 'Sanırız bu sayfayı Bite yedi.',
    text: 'Burada değil ya da hiç olmadı. Kusura bakma.',
    back: 'Başa dön',
    biteAlt: 'Özür dileyen Bite',
  },
  footer: {
    night: 'İyi geceler. Yarın aynı plan.',
    question: 'O zamana kadar bir şey lazım olursa:',
    biteAlt: 'Uyuyan Bite',
    note: 'Benchbite tıbbi tavsiyenin yerini tutmaz.',
    links: 'Diğer',
    privacy: 'Gizlilik',
    terms: 'Koşullar',
    imprint: 'Künye',
    support: 'Destek',
    deleteAccount: 'Hesabı sil',
    withdrawConsent: 'Onayı geri çek',
    exportData: 'Verileri dışa aktar',
  },
  legal: {
    asOf: 'Güncelleme',
    onThisPage: 'Bu sayfada',
    translated: 'Bu bir çeviridir. Esas alınan, Almanca metindir.',
    readGerman: 'Almanca metni oku',
  },
  privacy: { title: 'Gizlilik politikası' },
  terms: { title: 'Kullanım koşulları' },
  imprint: {
    title: 'Künye',
    provider: '§ 5 DDG uyarınca bilgiler',
    country: 'Almanya',
    contact: 'İletişim',
    email: 'E-posta',
    dispute: 'Tüketici uyuşmazlıklarının çözümü',
    disputeText:
      'Bir tüketici hakem kurulu önündeki uyuşmazlık çözüm süreçlerine katılmaya ne istekliyiz ne de yükümlüyüz.',
  },
  connectHelp: {
    title: 'Benchbite’ı Claude ya da ChatGPT’de kullan',
    text: 'Benchbite’ı kullandığın asistana bağla; ona antrenmanını ve beslenmeni sor ya da bir öğün kaydettir. Bunun için premium gerekir.',
    address: 'Ona vereceğin adres',
    copy: 'Kopyala',
    copied: 'Kopyalandı',
    claude: 'Claude’da',
    claudeSteps: [
      'Ayarlar’ı, sonra Bağlayıcılar’ı aç.',
      '“Özel bağlayıcı ekle”yi seç, adını Benchbite koy ve adresi yapıştır.',
      '“Bağlan”ı seç, Benchbite hesabınla giriş yap ve erişime izin ver.',
    ],
    chatgpt: 'ChatGPT’de',
    chatgptSteps: [
      'Ayarlar’ı, sonra “Uygulamalar ve bağlayıcılar”ı aç ve Gelişmiş’ten geliştirici modunu aç.',
      '“Oluştur”u seç, adını Benchbite koy, adresi yapıştır ve OAuth’u seç.',
      'Benchbite hesabınla giriş yap ve erişime izin ver.',
    ],
    after:
      'Asistan bundan sonra sen istediğinde verilerini okur ve değiştirir. Onu uygulamada Ayarlar’da, Bağlı asistanlar altında görürsün ve istediğin zaman bağlantısını kesebilirsin.',
    abilities: 'Neler yapabilir',
    abilityList: [
      {
        title: 'Antrenman',
        text: 'Planını, hafta hafta antrenmanlarını, rekorlarını ve nabzını okur. Bir antrenmanı ve alternatiflerini oluşturur ya da değiştirir.',
      },
      {
        title: 'Beslenme',
        text: 'Bir günde ne yediğini okur, bir öğünü anlattığından ya da fotoğrafından kaydeder, bir kaydı düzeltir ya da siler, tarifleri ve favorileri kaydeder.',
      },
      {
        title: 'Kilo ve hedefler',
        text: 'Kilonu okur ve kaydeder, günlük kalori ve makro hedeflerini okur ya da belirler.',
      },
      {
        title: 'Haftan',
        text: 'Bir haftayı özetler: yapılan ve kaçırılan antrenmanlar, kalori, protein ve kilo.',
      },
    ],
    limits:
      'Bir şeyi kaydetmeden, değiştirmeden ya da silmeden önce sana sorması söylenmiştir. Hesabını silemez, aboneliğini değiştiremez, şifreni göremez.',
    tryAsking: 'Şunları sormayı dene',
    prompts: [
      'Bu hafta antrenmanlarım nasıl geçti, neleri kaçırdım?',
      'Kahvaltıda iki yumurta ve bir dilim kızarmış ekmek yedim. Kaydet.',
      'Hedefime göre yeterince protein alıyor muyum? Son beş güne bak.',
      'Push antrenmanımın yalnızca dambılla yapılan bir ev versiyonunu ekle.',
    ],
    trouble: 'Bir şey ters giderse',
    troubleList: [
      {
        question: 'Premium gerektiğini söylüyor',
        answer:
          'Asistan bağlamak premium’un bir parçası. Uygulamada Ayarlar’dan premium’u başlat, sonra yeniden bağlan.',
      },
      {
        question: 'Giriş tamamlanmıyor',
        answer:
          'Uygulamada kullandığın hesapla giriş yap. Apple ya da Google ile mi kaydoldun? Giriş sayfasında Apple ya da Google ile devam et. Misafir olarak kullanıyorsan henüz hesabın yok: önce uygulamada bir hesap oluştur.',
      },
      {
        question: 'Çalışmayı bıraktı ya da yeniden bağlanmamı istiyor',
        answer:
          'Benchbite’ı asistanının bağlayıcılarından kaldır ve yukarıdaki adresle yeniden ekle.',
      },
      {
        question: 'Bir yiyeceği ya da egzersizi bulamıyor',
        answer:
          'Türkçe, İngilizce ya da Almanca sor veya İngilizce adını söyle. Bulamadığı bir yiyeceğin değerlerini tahmin edip senin yiyeceğin olarak kaydedebilir.',
      },
    ],
    stuck: 'Hâlâ olmadı mı?',
    stuckBefore: '',
    stuckLink: 'Destek sayfasından',
    stuckAfter: ' bize yaz ve hangi asistanı kullandığını söyle.',
    privacyBefore: 'Bir asistan bağlıyken verilerinin nasıl işlendiği: ',
    privacyLink: 'gizlilik politikası',
    privacyAfter: ', bölüm 7a.',
  },
  support: {
    title: 'Nasıl yardımcı olabiliriz?',
    text: 'Bize yaz; bir şey çalışmıyorsa cihazını ve uygulama sürümünü de belirt.',
    app: 'Uygulamayla ilgili yardım',
    privacy: 'Verilerin ve gizlilik',
    questions: 'Sık sorulan sorular',
    deleteQuestion: 'Hesabımı veya misafir verilerimi nasıl silerim?',
    questionPlaceholder: '[SORU VE YANIT]',
    form: {
      title: 'Bize mesaj gönder',
      text: 'Verdiğin adrese genellikle iki iş günü içinde yanıt veririz.',
      topic: 'Konu nedir?',
      topics: {
        question: 'Bir soru',
        problem: 'Bir şey çalışmıyor',
        privacy: 'Verilerim ve gizlilik',
        other: 'Başka bir şey',
      },
      email: 'E-posta adresin',
      emailPlaceholder: 'ad@ornek.com',
      name: 'Adın',
      optional: '(isteğe bağlı)',
      message: 'Mesaj',
      turnstile: 'Cloudflare Turnstile, insan olduğunu arka planda sessizce kontrol eder.',
      privacyLink: 'Mesajını nasıl işliyoruz',
      send: 'Mesajı gönder',
      sentTitle: 'Mesaj gönderildi',
      sentText: 'Teşekkürler! Verdiğin adrese genellikle iki iş günü içinde yanıt vereceğiz.',
      failedTitle: 'Mesajın gönderilemedi',
      failedText:
        'Bir sorun çıktı ya da bugün buradan zaten birkaç mesaj gönderildi. Bunun yerine bize e-postayla yaz:',
      back: 'Desteğe dön',
    },
  },
  deleteAccount: {
    title: 'Benchbite hesabını sil',
    text: 'Hesaplar ve misafir verileri uygulamadan, bir hesap ayrıca e-posta adresiyle buradan silinebilir. Silme işlemi geri alınamaz.',
    inApp: 'Uygulamada',
    steps: [
      'Benchbite’ı aç. Hesabın varsa önce giriş yap.',
      'Ayarlar’a git ve hesabını veya misafir verilerini silme seçeneğini seç.',
      'Onayla.',
    ],
    guestNote:
      'Benchbite’ı misafir olarak mı kullanıyorsun? Uygulamayı kaldırmadan önce verilerini uygulamanın içinden sil. Misafir verilerinin e-posta adresi olmadığı için onları sonradan bulamayız.',
    withoutApp: 'Uygulama olmadan',
    withoutAppText:
      'Hesabının e-posta adresini gir. O adrese bir bağlantı göndeririz, açtığı sayfada onaylarsın.',
    emailLabel: 'E-posta',
    emailPlaceholder: 'sen@ornek.com',
    send: 'Bağlantı gönder',
    linkNote: 'Bağlantı bir kez, 30 dakika boyunca çalışır.',
    kept: 'Neler silinir, neler kalır',
    keptItems: [
      { title: 'Silinenler', text: 'Hesabın ve sana ait her şey, çoğunlukla 24 saat içinde.' },
      {
        title: 'En fazla 45 gün kalanlar',
        text: 'Hesabının verilerinin veritabanımızın yedeklerindeki kopyaları 7 güne kadar, sunucularımızın kayıtlarındaki kopyaları 7 güne kadar ve e-posta gönderim hizmetinin sana gönderdiğimiz e-postalara ait kayıtları 28 güne kadar, yedeklerinde ise en fazla 14 gün daha. Fotoğraf gibi dosyalar yedeklerde yer almaz. Bite’ın arkasındaki yapay zekâ bu hizmetlerden biri değil: neyi sakladığını gizlilik politikası anlatır. E-postaların ve isteklerin ne sıklıkla gönderilebileceğini sınırlayan kayıtlar, örneğin bu sayfadan yapılan bir istek, 3 güne kadar saklanır.',
      },
      {
        title: 'Daha uzun saklananlar',
        text: 'Bize yazdığın e-postalar: isteğin sonuçlandıktan altı ay sonrasına kadar, veri korumayla ilgili isteklerde üç yıl, satın alma ve iadelerde vergi hukukunun gerektirdiği süre boyunca. Bu web sitesinin ziyaretlerine ve botlara karşı yapılan kontrollere ait kayıtlar IP adresini içerir ama hesabını içermez; ne kadar saklandıklarını gizlilik politikası anlatır.',
      },
      {
        title: 'Bizim silemeyeceklerimiz',
        text: 'Satın almalar ve abonelikler; bunları App Store veya Google Play saklar. Sana gönderdiğimiz e-postalar gelen kutunda kalır. Bağladığın Claude veya ChatGPT gibi bir yapay zekâ asistanının okudukları sağlayıcısındadır: onları orada silersin.',
      },
    ],
  },
  deleteLink: {
    sentTitle: 'E-postanı kontrol et',
    sentText: 'Bu adresi kullanan bir hesap varsa, ona silme bağlantısı gönderdik.',
    sentHow:
      'Bağlantıyı herhangi bir cihazda aç, sonra açılan sayfada onayla. Açmak henüz hiçbir şeyi silmez.',
    sentNote:
      'Bağlantı bir kez, 30 dakika boyunca çalışır. Gelmedi mi? Spam klasörüne bak ya da bir dakika sonra yeniden iste.',
    anotherEmail: 'Başka e-posta kullan',
    confirmTitle: 'Hesabın silinsin mi?',
    confirmText: 'Aşağıdakilerin hepsi kalıcı olarak silinir. Geri getirilemez.',
    items: [
      'Planın, antrenmanların ve geçmişin',
      'Öğünler, tarifler ve kendi besinlerin',
      'Kilo, hedefler ve ilerleme',
      'Bite ile sohbetler, fotoğraflar ve sesler',
      'Bite’ın tuttuğu notlar ve egzersiz fotoğrafların',
    ],
    subscription:
      'App Store veya Google Play aboneliğin bununla iptal olmaz. Ödemeyi durdurmak için orada iptal et.',
    delete: 'Kalıcı olarak sil',
    keep: 'Hesabımı tut',
    failed: 'Şu an silemedik. Birazdan tekrar dene.',
    noLink: 'Bu sayfa e-postadaki bağlantıyla açılır. Silme sayfasından bir bağlantı iste.',
    noScript:
      'Bu sayfanın bağlantıyı okuması için JavaScript gerekir. Hesabını uygulamadan da silebilirsin.',
    doneTitle: 'Hesabın silindi',
    doneText:
      'Benchbite’ta sana ait olan her şey silindi. Bizimle antrenman yaptığın için teşekkürler.',
    doneNote:
      'Telefonundaki uygulama artık yeni bir misafir olarak başlar. Mağaza aboneliği, App Store veya Google Play’den iptal edene kadar sürer.',
    backToStart: 'Ana sayfaya dön',
    expiredTitle: 'Bu bağlantı artık çalışmıyor',
    expiredText: 'Bu bağlantının 30 dakikalık süresi doldu ya da zaten kullanıldı.',
    askAgain: 'Yeni bağlantı iste',
  },
  withdrawConsent: {
    title: 'Bir onayı geri çek',
    text: 'Verdiğin bir onayı istediğin zaman geri çekebilirsin. Ondan önce yapılanlar hukuka uygun kalır.',
    inApp: 'Uygulamada',
    steps: [
      'Benchbite’ı aç ve Ayarlar’a git.',
      'Gizlilik altında, onayın yanındaki Geri çek’i seç.',
    ],
    guestNote:
      'Benchbite’ı misafir olarak mı kullanıyorsun? Uygulamada geri çek. Misafir verilerinin e-posta adresi yok, bu yüzden onları burada bulamayız.',
    withoutApp: 'Uygulama olmadan',
    withoutAppText:
      'Onayı seç ve hesabının e-posta adresini gir. Bir bağlantı göndeririz, sen de açtığı sayfada onaylarsın.',
    consentLabel: 'Onay',
    consents: {
      ai: { title: 'Yapay zekâ özellikleri', text: 'Bite ve fotoğraftan öğünler' },
      health: {
        title: 'Sağlık verileri',
        text: 'Profilin ve planın. Onsuz uygulama kurulumu yeniden başlatır.',
      },
    },
    emailLabel: 'E-posta',
    emailPlaceholder: 'sen@ornek.com',
    send: 'Bağlantı gönder',
    linkNote: 'Bağlantı bir kez, 30 dakika boyunca çalışır.',
    deleteInstead: 'Her şeyi bitirmek için',
    deleteLink: 'bunun yerine hesabını sil.',
  },
  withdrawLink: {
    sentTitle: 'E-postana bak',
    sentText:
      'Bu adresi bir hesap kullanıyorsa, ona onayı geri çekmek için bir bağlantı gönderdik.',
    sentHow:
      'Bağlantıyı herhangi bir cihazda aç, sonra açtığı sayfada onayla. Açmak henüz hiçbir şeyi değiştirmez.',
    sentNote:
      'Bağlantı bir kez, 30 dakika boyunca çalışır. Gelmedi mi? Spam klasörüne bak ya da bir dakika sonra tekrar iste.',
    anotherEmail: 'Başka bir e-posta kullan',
    deletes: 'Sileceklerimiz',
    confirm: 'Geri çek ve sil',
    keep: 'Vazgeç',
    health: {
      title: 'Sağlık verileri onayını geri çekmek istiyor musun?',
      text: 'Benchbite onsuz planını oluşturamaz. Uygulama kurulumu yeniden başlatır.',
      items: [
        'Profilin, kilon ve planın',
        'Tüm antrenmanlar, öğünler ve rekorlar',
        'Bite ile sohbetlerin, çünkü onlar da bu verilere ihtiyaç duyar',
      ],
      stays:
        'hesabın, premium ve kendi besinlerin, tariflerin ve egzersizlerin. Onları da bitirmek için hesabını sil.',
    },
    ai: {
      title: 'Yapay zekâ onayını geri çekmek istiyor musun?',
      text: 'Bite ve fotoğraftan öğünler durur, Google’a artık hiçbir şey göndermeyiz.',
      items: [
        'Bite ile tüm sohbetlerin, fotoğrafları ve sesli mesajlarıyla',
        'Bite’ın senin hakkındaki defteri',
      ],
      stays: 'kaydettiğin öğünler, fotoğraftan olanlar da.',
    },
    staysLabel: 'Kalanlar:',
    failed: 'Şu an geri çekemedik. Birazdan tekrar dene.',
    noLink: 'Bu sayfa e-postadaki bağlantıyla açılır. Geri çekme sayfasından bir bağlantı iste.',
    noScript:
      'Bu sayfanın bağlantıyı okuması için JavaScript gerekir. Onayı uygulamada da geri çekebilirsin.',
    doneTitle: 'Onayın geri çekildi',
    doneText: 'Ona dayananları sildik. Hesabın kalıyor.',
    doneNote:
      'Telefonundaki uygulama bunu bir sonraki açışında görür. Onayı orada istediğin zaman yeniden verebilirsin.',
    backToStart: 'Başa dön',
    expiredTitle: 'Bu bağlantı artık çalışmıyor',
    expiredText: 'Bu bağlantının 30 dakikalık süresi doldu ya da zaten kullanıldı.',
    askAgain: 'Yeni bağlantı iste',
  },
  exportData: {
    title: 'Verilerini dışa aktar',
    text: 'Benchbite’ın senin hakkında tuttuğu her şeyin bir kopyasını tek bir dosya olarak al.',
    inApp: 'Uygulamada',
    steps: [
      'Benchbite’ı aç ve Ayarlar’a git.',
      'Gizlilik altında, Verilerin’in yanındaki Dışa aktar’ı seç.',
    ],
    guestNote:
      'Benchbite’ı misafir olarak mı kullanıyorsun? Uygulamada dışa aktar. Misafir verilerinin e-posta adresi yok, bu yüzden onları burada bulamayız.',
    withoutApp: 'Uygulama olmadan',
    withoutAppText:
      'Hesabının e-posta adresini gir. Bir bağlantı göndeririz, sen de dosyayı açtığı sayfadan indirirsin.',
    emailLabel: 'E-posta',
    emailPlaceholder: 'sen@ornek.com',
    send: 'Bağlantı gönder',
    linkNote: 'Bağlantı 30 dakika boyunca çalışır.',
    holds: 'Dosyada',
    holdsText:
      'Profil, hedef ve kilolar; planın, antrenmanların ve rekorların; öğünler, su ve adımlar; kendi besinlerin, tariflerin ve egzersizlerin; Bite ile sohbetler, fotoğrafları ve sesli mesajlarıyla, onun defteri ve her cevabın ne kullandığı; onayların. Bir ZIP dosyası: verilerin JSON olarak, başka uygulamaların okuduğu bir biçimde, ve fotoğrafların ile sesli mesajların.',
  },
  exportLink: {
    sentTitle: 'E-postana bak',
    sentText:
      'Bu adresi bir hesap kullanıyorsa, ona verilerini indirmesi için bir bağlantı gönderdik.',
    sentHow: 'Bağlantıyı herhangi bir cihazda aç, sonra dosyayı açtığı sayfadan indir.',
    sentNote:
      'Bağlantı 30 dakika boyunca çalışır. Gelmedi mi? Spam klasörüne bak ya da bir dakika sonra tekrar iste.',
    anotherEmail: 'Başka bir e-posta kullan',
    downloadTitle: 'Verilerini indir',
    downloadText: 'Dosyada sağlık verilerin var. Onu güvenli bir yerde sakla.',
    downloadNote:
      'Dışa aktarma sayfasında sayılan her şeyi içeren tek bir ZIP dosyası: verilerin JSON olarak, fotoğrafların ve sesli mesajların.',
    download: 'İndir',
    backToStart: 'Başa dön',
    again: 'Bağlantı 30 dakika boyunca çalışır; olmazsa yeniden indirebilirsin.',
    failed: 'Dosyayı şu an oluşturamadık. Birazdan tekrar dene.',
    limited: 'Verilerini saatte iki kez indirebilirsin. Daha sonra tekrar dene.',
    noLink: 'Bu sayfa e-postadaki bağlantıyla açılır. Dışa aktarma sayfasından bir bağlantı iste.',
    noScript:
      'Bu sayfanın bağlantıyı okuması için JavaScript gerekir. Verilerini uygulamada da dışa aktarabilirsin.',
    expiredTitle: 'Bu bağlantı artık çalışmıyor',
    expiredText: 'Bu bağlantının 30 dakikalık süresi doldu.',
    askAgain: 'Yeni bağlantı iste',
  },
  connect: {
    title: 'Bir asistan bağla',
    loading: 'Yükleniyor…',
    signInTitle: 'Asistanını bağlamak için giriş yap',
    signInText:
      'Bir asistan Benchbite hesabına bağlanmak istiyor. Uygulamada kullandığın hesapla giriş yap.',
    email: 'E-posta',
    emailPlaceholder: 'sen@ornek.com',
    password: 'Şifre',
    signIn: 'Giriş yap',
    forgot: 'Şifreni mi unuttun? Uygulamada sıfırla.',
    wrongPassword: 'Bu e-posta ve şifre hiçbir hesapla eşleşmiyor.',
    captcha: "Cloudflare'in bir kontrolü botları uzak tutar.",
    or: 'veya',
    continueApple: 'Apple ile devam et',
    continueGoogle: 'Google ile devam et',
    noAccount:
      'Henüz hesabın yok mu? Asistan bağlamak Premium ile gelir. Hesabını oluştur ve Premium’u Benchbite uygulamasında başlat.',
    allowTitle: '{client} Benchbite hesabına bağlansın mı?',
    allowText: '{client} hesabına erişim istiyor.',
    returnsTo: 'Döneceği adres',
    signedInAs: 'Giriş yapılan hesap',
    otherAccount: 'Başka hesap kullan',
    canTitle: '{client} şunları yapabilecek',
    can: [
      'Antrenmanlarını, rekorlarını, nabzını ve geçmişini görmek',
      'Öğünlerini, hedeflerini, kilonu ve vücut yağınla birlikte vücut ölçülerini görmek',
      'Öğün eklemek, düzeltmek ve silmek; tarif kaydetmek ve değiştirmek, favori kaydetmek; kilonu ve vücut ölçülerini kaydetmek',
      'Antrenmanları ve alternatiflerini oluşturmak, değiştirmek ve arşivlemek; hedeflerini değiştirmek',
    ],
    cannot:
      'Antrenman başlatamaz, bitiremez veya yaptığın bir antrenmanı düzeltemez; antrenman ya da tarif silemez, aboneliğini değiştiremez.',
    provider:
      'Antrenmanların, öğünlerin, kilon ve vücut ölçülerin {client} hizmetini sunan şirkete gider ve onun koşullarına göre işlenir. Bağlantıyı istediğin zaman {client} içinden ya da Benchbite ayarlarından kesebilirsin.',
    allow: 'İzin ver',
    deny: 'İzin verme',
    privacy: 'Benchbite verilerini nasıl işler:',
    privacyLink: 'Gizlilik politikası',
    premiumTitle: '{client} bağlamak Premium ile gelir',
    premiumText:
      'Hesabında Premium yok. Benchbite uygulamasında başlat, sonra {client} hizmetini yeniden bağla.',
    back: '{client} hizmetine dön',
    connectedTitle: '{client} bağlandı',
    connectedText: '{client} hizmetine dönüyorsun. Ona antrenmanını sor ya da ne yediğini anlat.',
    notHappening: 'Bir şey olmuyor mu?',
    goBack: '{client} hizmetine dön',
    expiredTitle: 'Bu bağlantı artık çalışmıyor',
    expiredText:
      'Daha önce kullanıldı ya da çok bekledi. Asistanından bağlamayı yeniden başlat, yeni bir bağlantı açar.',
    failed: 'Bir şeyler ters gitti. Birazdan yeniden dene.',
    tryAgain: 'Yeniden dene',
    noScript: 'Bu sayfanın seni giriş yaptırması için JavaScript gerekir.',
  },
};
