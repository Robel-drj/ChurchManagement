import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app_language.dart';
import 'translations.dart';

/// Currently chosen app language. Same pattern as darkModeEnabled in
/// core/theme/theme_settings.dart: change the value and every listener
/// (the whole app) rebuilds instantly, no restart needed.
final appLanguage = ValueNotifier<AppLanguage>(AppLanguage.english);

const String _languagePreferenceKey = 'app_language';

/// Loads the saved language choice. Call once at startup, before runApp.
Future<void> loadLanguageSetting() async {
  final preferences = await SharedPreferences.getInstance();
  appLanguage.value =
      AppLanguage.fromCode(preferences.getString(_languagePreferenceKey));
}

/// Changes the language instantly and saves the choice on the phone,
/// so it stays after the app is closed and opened again.
Future<void> setAppLanguage(AppLanguage language) async {
  appLanguage.value = language;
  final preferences = await SharedPreferences.getInstance();
  await preferences.setString(_languagePreferenceKey, language.code);
}

/// Translates [key] into the chosen language.
///
/// Falls back to English when a word is not translated yet, and to the
/// key itself when the word does not exist at all, so the app never
/// crashes over a missing translation. Use {name} placeholders in the
/// text and pass their values in [params].
String tr(String key, {Map<String, String> params = const {}}) {
  final code = appLanguage.value.code;
  var text = appTranslations[code]?[key] ??
      appTranslations[AppLanguage.english.code]?[key] ??
      key;
  params.forEach((name, value) {
    text = text.replaceAll('{$name}', value);
  });
  return text;
}
