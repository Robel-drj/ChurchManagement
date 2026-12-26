/// Languages the member app can show.
///
/// To add another language later:
/// 1. Add one value here (code + names).
/// 2. Add one translation map in translations.dart and register it in
///    [appTranslations] under the same code.
/// The Settings picker lists every value here automatically.
enum AppLanguage {
  english(code: 'en', englishName: 'English', nativeName: 'English'),
  amharic(code: 'am', englishName: 'Amharic', nativeName: 'አማርኛ');

  const AppLanguage({
    required this.code,
    required this.englishName,
    required this.nativeName,
  });

  /// Short language code saved on the phone, e.g. 'en' or 'am'.
  final String code;

  /// Name of the language in English, e.g. 'Amharic'.
  final String englishName;

  /// Name of the language in itself, e.g. 'አማርኛ'. Shown in Settings.
  final String nativeName;

  static AppLanguage fromCode(String? code) {
    for (final language in AppLanguage.values) {
      if (language.code == code) return language;
    }
    return AppLanguage.english;
  }
}
