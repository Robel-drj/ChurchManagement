/// Verse of the Day data.
///
/// Stage 1: 52 verses built into the app, chosen automatically by date —
/// the same verse all day for everyone, the next verse tomorrow, wrapping
/// back to the first after the last one. No internet or backend needed.
///
/// Later stage: when a church admin / content creator adds a verse for
/// today on the server, pass it as [serverVerse] to [DailyVerses.forDate]
/// and it overrides the automatic verse for that day.
class DailyVerse {
  final String amharic;
  final String english;
  final String referenceAmharic;
  final String referenceEnglish;

  const DailyVerse({
    required this.amharic,
    required this.english,
    required this.referenceAmharic,
    required this.referenceEnglish,
  });
}

class DailyVerses {
  DailyVerses._();

  /// Today's verse. A [serverVerse] (added by church admin / content
  /// creator for today) wins over the automatic rotation.
  static DailyVerse today({DailyVerse? serverVerse}) {
    return forDate(DateTime.now(), serverVerse: serverVerse);
  }

  static DailyVerse forDate(DateTime date, {DailyVerse? serverVerse}) {
    if (serverVerse != null) return serverVerse;
    final localDate = DateTime(date.year, date.month, date.day);
    final daysSinceEpoch =
        localDate.difference(DateTime(1970, 1, 1)).inDays;
    final index = daysSinceEpoch % verses.length;
    return verses[index];
  }

  static const List<DailyVerse> verses = [
    DailyVerse(
      amharic: 'እግዚአብሔር እረኛዬ ነው፥ የሚያሳጣኝም የለም።',
      english: 'The Lord is my shepherd; I shall not want.',
      referenceAmharic: 'መዝሙር 23፥1',
      referenceEnglish: 'Psalm 23:1',
    ),
    DailyVerse(
      amharic: 'እግዚአብሔር መጠጊያችንና ኃይላችን ነው፥ በሚያገኘን መከራም ፈጥኖ የሚረዳ ነው።',
      english:
          'God is our refuge and strength, a very present help in trouble.',
      referenceAmharic: 'መዝሙር 46፥1',
      referenceEnglish: 'Psalm 46:1',
    ),
    DailyVerse(
      amharic: 'በፍጹም ልብህ በእግዚአብሔር ታመን፥ በራስህም ማስተዋል አትደገፍ።',
      english:
          'Trust in the Lord with all your heart and lean not on your own understanding.',
      referenceAmharic: 'ምሳሌ 3፥5',
      referenceEnglish: 'Proverbs 3:5',
    ),
    DailyVerse(
      amharic: 'አትፍራ፥ እኔ ከአንተ ጋር ነኝና፤ አትደንግጥ፥ እኔ አምላክህ ነኝና።',
      english:
          'Do not fear, for I am with you; do not be dismayed, for I am your God.',
      referenceAmharic: 'ኢሳይያስ 41፥10',
      referenceEnglish: 'Isaiah 41:10',
    ),
    DailyVerse(
      amharic:
          'እግዚአብሔር ዓለሙን እንዲሁ ወድዶአልና በርሱ የሚያምን ሁሉ የዘላለም ሕይወት እንዲኖረው እንጂ እንዳይጠፋ አንድያ ልጁን ሰጥቶአል።',
      english:
          'For God so loved the world that he gave his one and only Son, that whoever believes in him shall not perish but have eternal life.',
      referenceAmharic: 'ዮሐንስ 3፥16',
      referenceEnglish: 'John 3:16',
    ),
    DailyVerse(
      amharic: 'ኃይልን በሚሰጠኝ በክርስቶስ ሁሉን እችላለሁ።',
      english: 'I can do all things through Christ who strengthens me.',
      referenceAmharic: 'ፊልጵስዩስ 4፥13',
      referenceEnglish: 'Philippians 4:13',
    ),
    DailyVerse(
      amharic: 'እግዚአብሔርን ለሚወዱት ሁሉ ለበጎ እንዲደረግ እናውቃለን።',
      english:
          'And we know that in all things God works for the good of those who love him.',
      referenceAmharic: 'ሮሜ 8፥28',
      referenceEnglish: 'Romans 8:28',
    ),
    DailyVerse(
      amharic: 'አትፍራ አትደንግጥም፥ አምላክህ እግዚአብሔር በምትሄድበት ሁሉ ከአንተ ጋር ነውና።',
      english:
          'Do not be afraid; do not be discouraged, for the Lord your God will be with you wherever you go.',
      referenceAmharic: 'ኢያሱ 1፥9',
      referenceEnglish: 'Joshua 1:9',
    ),
    DailyVerse(
      amharic: 'እግዚአብሔር ያደረጋት ቀን ይህች ናት፥ በእርስዋ ሐሴት እናድርግ ደስም ይበለን።',
      english:
          'This is the day the Lord has made; let us rejoice and be glad in it.',
      referenceAmharic: 'መዝሙር 118፥24',
      referenceEnglish: 'Psalm 118:24',
    ),
    DailyVerse(
      amharic: 'እናንተ ደካሞች ሸክማችሁም የከበደ ሁሉ ወደ እኔ ኑ፥ እኔም አሳርፋችኋለሁ።',
      english:
          'Come to me, all you who are weary and burdened, and I will give you rest.',
      referenceAmharic: 'ማቴዎስ 11፥28',
      referenceEnglish: 'Matthew 11:28',
    ),
    DailyVerse(
      amharic: 'እኔ መንገድና እውነት ሕይወትም ነኝ።',
      english: 'I am the way and the truth and the life.',
      referenceAmharic: 'ዮሐንስ 14፥6',
      referenceEnglish: 'John 14:6',
    ),
    DailyVerse(
      amharic: 'በመጀመሪያ እግዚአብሔር ሰማይንና ምድርን ፈጠረ።',
      english: 'In the beginning God created the heavens and the earth.',
      referenceAmharic: 'ዘፍጥረት 1፥1',
      referenceEnglish: 'Genesis 1:1',
    ),
    DailyVerse(
      amharic: 'ሰማያት የእግዚአብሔርን ክብር ይናገራሉ።',
      english: 'The heavens declare the glory of God.',
      referenceAmharic: 'መዝሙር 19፥1',
      referenceEnglish: 'Psalm 19:1',
    ),
    DailyVerse(
      amharic: 'እግዚአብሔር ብርሃኔና መድኃኒቴ ነው፥ የሚያስፈራኝ ማን ነው?',
      english: 'The Lord is my light and my salvation — whom shall I fear?',
      referenceAmharic: 'መዝሙር 27፥1',
      referenceEnglish: 'Psalm 27:1',
    ),
    DailyVerse(
      amharic: 'መንገድህን በእግዚአብሔር ላይ ጣል፥ በእርሱም ታመን፥ እርሱም ያደርጋል።',
      english:
          'Commit your way to the Lord; trust in him and he will do this.',
      referenceAmharic: 'መዝሙር 37፥5',
      referenceEnglish: 'Psalm 37:5',
    ),
    DailyVerse(
      amharic: 'አምላክ ሆይ፥ ንጹሕ ልብን ፍጠርልኝ፥ የቀና መንፈስንም በውስጤ አድስ።',
      english:
          'Create in me a pure heart, O God, and renew a steadfast spirit within me.',
      referenceAmharic: 'መዝሙር 51፥10',
      referenceEnglish: 'Psalm 51:10',
    ),
    DailyVerse(
      amharic: 'ጥበብ ያለው ልብ እንዲኖረን ቀኖቻችንን እንድንቈጥር አስተምረን።',
      english:
          'Teach us to number our days, that we may gain a heart of wisdom.',
      referenceAmharic: 'መዝሙር 90፥12',
      referenceEnglish: 'Psalm 90:12',
    ),
    DailyVerse(
      amharic: 'ዓይኖቼን ወደ ተራሮች አነሣለሁ፥ ረዳቴ ከወዴት ይመጣል?',
      english:
          'I lift up my eyes to the mountains — where does my help come from?',
      referenceAmharic: 'መዝሙር 121፥1',
      referenceEnglish: 'Psalm 121:1',
    ),
    DailyVerse(
      amharic: 'ረዳቴ ሰማይንና ምድርን ከፈጠረው ከእግዚአብሔር ዘንድ ነው።',
      english: 'My help comes from the Lord, the Maker of heaven and earth.',
      referenceAmharic: 'መዝሙር 121፥2',
      referenceEnglish: 'Psalm 121:2',
    ),
    DailyVerse(
      amharic: 'ሥራህን በእግዚአብሔር ላይ ጣል፥ አሳብህም ይጸናል።',
      english:
          'Commit to the Lord whatever you do, and he will establish your plans.',
      referenceAmharic: 'ምሳሌ 16፥3',
      referenceEnglish: 'Proverbs 16:3',
    ),
    DailyVerse(
      amharic: 'ለሁሉ ነገር ጊዜ አለው፥ ለሰማይ በታች ላለው ሥራ ሁሉ ወራት አለው።',
      english:
          'There is a time for everything, and a season for every activity under the heavens.',
      referenceAmharic: 'መክብብ 3፥1',
      referenceEnglish: 'Ecclesiastes 3:1',
    ),
    DailyVerse(
      amharic: 'በእግዚአብሔር የሚታመኑ ግን ኃይላቸውን ያድሳሉ።',
      english: 'But those who hope in the Lord will renew their strength.',
      referenceAmharic: 'ኢሳይያስ 40፥31',
      referenceEnglish: 'Isaiah 40:31',
    ),
    DailyVerse(
      amharic:
          'እኔ ስለ እናንተ የማስበውን አሳብ አውቃለሁ፥ የሰላም አሳብ ነው እንጂ የክፉ አይደለም።',
      english:
          'For I know the plans I have for you, plans to prosper you and not to harm you.',
      referenceAmharic: 'ኤርምያስ 29፥11',
      referenceEnglish: 'Jeremiah 29:11',
    ),
    DailyVerse(
      amharic: 'የእግዚአብሔር ምሕረት ስለማያልቅ አልጠፋንም፥ ርኅራኄውም አያልቅም።',
      english:
          'Because of the Lord\'s great love we are not consumed, for his compassions never fail.',
      referenceAmharic: 'ሰቆቃወ ኤርምያስ 3፥22',
      referenceEnglish: 'Lamentations 3:22',
    ),
    DailyVerse(
      amharic: 'ፍትሕን እንድታደርግ፥ ምሕረትንም እንድትወድ፥ ከአምላክህም ጋር በትሕትና እንድትሄድ።',
      english: 'Act justly, love mercy, and walk humbly with your God.',
      referenceAmharic: 'ሚክያስ 6፥8',
      referenceEnglish: 'Micah 6:8',
    ),
    DailyVerse(
      amharic: 'ብርሃናችሁ በሰዎች ፊት እንዲሁ ይብራ።',
      english: 'Let your light shine before others.',
      referenceAmharic: 'ማቴዎስ 5፥16',
      referenceEnglish: 'Matthew 5:16',
    ),
    DailyVerse(
      amharic: 'አስቀድማችሁ የእግዚአብሔርን መንግሥትና ጽድቁን ሹ።',
      english: 'Seek first his kingdom and his righteousness.',
      referenceAmharic: 'ማቴዎስ 6፥33',
      referenceEnglish: 'Matthew 6:33',
    ),
    DailyVerse(
      amharic: 'ለምኑ ይሰጣችኋልም፥ ሹ ታገኛላችሁም፥ ምቱ ይከፈትላችኋልም።',
      english:
          'Ask and it will be given to you; seek and you will find; knock and the door will be opened to you.',
      referenceAmharic: 'ማቴዎስ 7፥7',
      referenceEnglish: 'Matthew 7:7',
    ),
    DailyVerse(
      amharic: 'እኔም እስከ ዓለም ፍጻሜ ድረስ ሁልጊዜ ከእናንተ ጋር ነኝ።',
      english:
          'And surely I am with you always, to the very end of the age.',
      referenceAmharic: 'ማቴዎስ 28፥20',
      referenceEnglish: 'Matthew 28:20',
    ),
    DailyVerse(
      amharic: 'ለሰው የማይቻል ለእግዚአብሔር ግን ይቻላል።',
      english:
          'With man this is impossible, but not with God; all things are possible with God.',
      referenceAmharic: 'ማርቆስ 10፥27',
      referenceEnglish: 'Mark 10:27',
    ),
    DailyVerse(
      amharic: 'ለእግዚአብሔር የማይቻለው ነገር የለምና።',
      english: 'For no word from God will ever fail.',
      referenceAmharic: 'ሉቃስ 1፥37',
      referenceEnglish: 'Luke 1:37',
    ),
    DailyVerse(
      amharic: 'በመጀመሪያ ቃል ነበረ፥ ቃልም በእግዚአብሔር ዘንድ ነበረ፥ ቃልም እግዚአብሔር ነበረ።',
      english:
          'In the beginning was the Word, and the Word was with God, and the Word was God.',
      referenceAmharic: 'ዮሐንስ 1፥1',
      referenceEnglish: 'John 1:1',
    ),
    DailyVerse(
      amharic: 'እኔ የዓለም ብርሃን ነኝ።',
      english: 'I am the light of the world.',
      referenceAmharic: 'ዮሐንስ 8፥12',
      referenceEnglish: 'John 8:12',
    ),
    DailyVerse(
      amharic: 'እኔ ሕይወት እንዲኖራቸው እንዲበዛላቸውም መጣሁ።',
      english:
          'I have come that they may have life, and have it to the full.',
      referenceAmharic: 'ዮሐንስ 10፥10',
      referenceEnglish: 'John 10:10',
    ),
    DailyVerse(
      amharic: 'እኔ የወይን ግንድ ነኝ፥ እናንተም ቅርንጫፎች ናችሁ።',
      english: 'I am the vine; you are the branches.',
      referenceAmharic: 'ዮሐንስ 15፥5',
      referenceEnglish: 'John 15:5',
    ),
    DailyVerse(
      amharic: 'መንፈስ ቅዱስ በእናንተ ላይ ሲወርድ ኃይልን ትቀበላላችሁ።',
      english:
          'But you will receive power when the Holy Spirit comes on you.',
      referenceAmharic: 'የሐዋርያት ሥራ 1፥8',
      referenceEnglish: 'Acts 1:8',
    ),
    DailyVerse(
      amharic: 'እኛ ገና ኃጢአተኞች ሳለን ክርስቶስ ስለ እኛ ሞተ።',
      english: 'While we were still sinners, Christ died for us.',
      referenceAmharic: 'ሮሜ 5፥8',
      referenceEnglish: 'Romans 5:8',
    ),
    DailyVerse(
      amharic: 'በአእምሮአችሁ መታደስ ተለወጡ እንጂ ይህን ዓለም አትምሰሉ።',
      english:
          'Do not conform to this world, but be transformed by the renewing of your mind.',
      referenceAmharic: 'ሮሜ 12፥2',
      referenceEnglish: 'Romans 12:2',
    ),
    DailyVerse(
      amharic: 'የተስፋ አምላክ ደስታንና ሰላምን ሁሉ ይሙላችሁ።',
      english: 'May the God of hope fill you with all joy and peace.',
      referenceAmharic: 'ሮሜ 15፥13',
      referenceEnglish: 'Romans 15:13',
    ),
    DailyVerse(
      amharic: 'ፍቅር ይታገሣል፥ ይራራልም።',
      english: 'Love is patient, love is kind.',
      referenceAmharic: '1ኛ ቆሮንቶስ 13፥4',
      referenceEnglish: '1 Corinthians 13:4',
    ),
    DailyVerse(
      amharic: 'ሥራችሁ ሁሉ በፍቅር ይሁን።',
      english: 'Do everything in love.',
      referenceAmharic: '1ኛ ቆሮንቶስ 16፥14',
      referenceEnglish: '1 Corinthians 16:14',
    ),
    DailyVerse(
      amharic: 'የመንፈስ ፍሬ ግን ፍቅር ደስታ ሰላም ትዕግሥት ቸርነት በጎነት ታማኝነት ነው።',
      english:
          'But the fruit of the Spirit is love, joy, peace, patience, kindness, goodness, faithfulness.',
      referenceAmharic: 'ገላትያ 5፥22',
      referenceEnglish: 'Galatians 5:22',
    ),
    DailyVerse(
      amharic: 'በጸጋ በእምነት ዳናችኋልና።',
      english: 'For it is by grace you have been saved, through faith.',
      referenceAmharic: 'ኤፌሶን 2፥8',
      referenceEnglish: 'Ephesians 2:8',
    ),
    DailyVerse(
      amharic: 'እርስ በርሳችሁ ቸሮችና ርኅሩኆች ሁኑ።',
      english: 'Be kind and compassionate to one another.',
      referenceAmharic: 'ኤፌሶን 4፥32',
      referenceEnglish: 'Ephesians 4:32',
    ),
    DailyVerse(
      amharic: 'ስለ ምንም አትጨነቁ፥ ነገር ግን በጸሎትና በምልጃ ልመናችሁን በእግዚአብሔር ፊት አቅርቡ።',
      english:
          'Do not be anxious about anything, but in every situation, by prayer and petition, present your requests to God.',
      referenceAmharic: 'ፊልጵስዩስ 4፥6',
      referenceEnglish: 'Philippians 4:6',
    ),
    DailyVerse(
      amharic: 'የምታደርጉትን ሁሉ ለሰው ሳይሆን ለጌታ እንደምታደርጉ ከልብ አድርጉት።',
      english:
          'Whatever you do, work at it with all your heart, as working for the Lord.',
      referenceAmharic: 'ቆላስይስ 3፥23',
      referenceEnglish: 'Colossians 3:23',
    ),
    DailyVerse(
      amharic: 'ሁልጊዜ ደስ ይበላችሁ።',
      english: 'Rejoice always.',
      referenceAmharic: '1ኛ ተሰሎንቄ 5፥16',
      referenceEnglish: '1 Thessalonians 5:16',
    ),
    DailyVerse(
      amharic: 'ሳታቋርጡ ጸልዩ።',
      english: 'Pray continually.',
      referenceAmharic: '1ኛ ተሰሎንቄ 5፥17',
      referenceEnglish: '1 Thessalonians 5:17',
    ),
    DailyVerse(
      amharic:
          'እግዚአብሔር የኃይልና የፍቅር ራስንም የመግዛት መንፈስ ሰጥቶናል እንጂ የፍርሃት መንፈስ አልሰጠንም።',
      english:
          'For the Spirit God gave us does not make us timid, but gives us power, love and self-discipline.',
      referenceAmharic: '2ኛ ጢሞቴዎስ 1፥7',
      referenceEnglish: '2 Timothy 1:7',
    ),
    DailyVerse(
      amharic: 'እምነት የሚታሰበውን ነገር የሚያስረግጥ የማይታየውንም ነገር የሚያስረዳ ነው።',
      english:
          'Faith is confidence in what we hope for and assurance about what we do not see.',
      referenceAmharic: 'ዕብራውያን 11፥1',
      referenceEnglish: 'Hebrews 11:1',
    ),
    DailyVerse(
      amharic: 'ከእናንተ ማንም ጥበብ ቢጎድለው ከእግዚአብሔር ይለምን፥ ይሰጠዋልም።',
      english:
          'If any of you lacks wisdom, you should ask God, and it will be given to you.',
      referenceAmharic: 'ያዕቆብ 1፥5',
      referenceEnglish: 'James 1:5',
    ),
    DailyVerse(
      amharic: 'እርሱ አስቀድሞ ወድዶናልና እኛ እንወዳለን።',
      english: 'We love because he first loved us.',
      referenceAmharic: '1ኛ ዮሐንስ 4፥19',
      referenceEnglish: '1 John 4:19',
    ),
  ];
}
