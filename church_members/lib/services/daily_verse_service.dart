import '../core/network/api_client.dart';
import '../data/daily_verses.dart';

/// Fetches the verse a church admin / content creator added for today.
///
/// Returns null when the church added no verse for today, and also on any
/// error (offline, timeout, server problem) — the caller then keeps the
/// automatic verse from the 52 built into the app, silently.
class DailyVerseService {
  final ApiClient _apiClient;

  DailyVerseService(this._apiClient);

  Future<DailyVerse?> getTodayVerse(String churchId) async {
    try {
      final response = await _apiClient
          .get('/churches/$churchId/daily-verses/today')
          .timeout(const Duration(seconds: 10));

      dynamic data = response;
      if (data is Map) {
        data = data['data'];
      }
      if (data is! Map) return null;

      final amharic = _asText(data['amharicText']);
      final english = _asText(data['englishText']);
      if (amharic.isEmpty && english.isEmpty) return null;

      return DailyVerse(
        amharic: amharic,
        english: english,
        referenceAmharic: _asText(data['referenceAmharic']),
        referenceEnglish: _asText(data['referenceEnglish']),
      );
    } catch (_) {
      return null;
    }
  }

  String _asText(Object? value) => value?.toString().trim() ?? '';
}
