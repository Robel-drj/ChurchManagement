
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface DailyVerse {
  id: string;
  churchId: string;
  verseDate: string;
  amharicText: string | null;
  englishText: string | null;
  referenceAmharic: string | null;
  referenceEnglish: string | null;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyVerseListResponse {
  success: boolean;
  message?: string;
  data: DailyVerse[];
}

export interface DailyVerseResponse {
  success: boolean;
  message?: string;
  data: DailyVerse;
}

export interface DailyVerseRequest {
  verseDate: string;
  amharicText: string;
  englishText: string;
  referenceAmharic: string;
  referenceEnglish: string;
}

@Injectable({
  providedIn: 'root',
})
export class DailyVerseService {
  private readonly apiUrl = 'https://church-management-api-41mj.onrender.com/api/churches';

  constructor(private http: HttpClient) {}

  getDailyVerses(
    churchId: string,
    from = '',
    to = ''
  ): Observable<DailyVerseListResponse> {
    let params = new HttpParams();

    if (from) {
      params = params.set('from', from);
    }

    if (to) {
      params = params.set('to', to);
    }

    return this.http.get<DailyVerseListResponse>(
      `${this.apiUrl}/${churchId}/daily-verses`,
      { params }
    );
  }

  createDailyVerse(
    churchId: string,
    data: DailyVerseRequest
  ): Observable<DailyVerseResponse> {
    return this.http.post<DailyVerseResponse>(
      `${this.apiUrl}/${churchId}/daily-verses`,
      data
    );
  }

  updateDailyVerse(
    churchId: string,
    verseId: string,
    data: DailyVerseRequest
  ): Observable<DailyVerseResponse> {
    return this.http.put<DailyVerseResponse>(
      `${this.apiUrl}/${churchId}/daily-verses/${verseId}`,
      data
    );
  }

  deleteDailyVerse(
    churchId: string,
    verseId: string
  ): Observable<DailyVerseResponse> {
    return this.http.delete<DailyVerseResponse>(
      `${this.apiUrl}/${churchId}/daily-verses/${verseId}`
    );
  }
}
