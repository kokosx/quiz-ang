import { CommonModule } from '@angular/common';
import { Component, OnDestroy, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Socket, io } from 'socket.io-client';

type Screen = 'join' | 'quiz';

type AnswerResult = {
  playerName: string;
  isCorrect: boolean;
  correctAnswer: number;
  scores: Array<{ name: string; score: number }>;
};

type NewQuestion = {
  question: string;
  answers: string[];
  timer: number;
};

@Component({
  selector: 'app-root',
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnDestroy {
  protected readonly screen = signal<Screen>('join');
  protected readonly name = signal('');
  protected readonly room = signal('');
  protected readonly joinError = signal('');
  protected readonly status = signal('Disconnected');

  protected readonly question = signal('Waiting for next question...');
  protected readonly answers = signal<string[]>([]);
  protected readonly selectedAnswer = signal<number | null>(null);
  protected readonly timeLeft = signal(0);
  protected readonly scores = signal<Array<{ name: string; score: number }>>([]);
  protected readonly lastResult = signal<AnswerResult | null>(null);
  protected readonly winner = signal<string | null>(null);
  protected readonly isSubmitting = signal(false);

  protected readonly sortedScores = computed(() =>
    [...this.scores()].sort((a, b) => b.score - a.score),
  );

  private socket: Socket | null = null;
  private countdownId: ReturnType<typeof setInterval> | null = null;

  protected joinGame(): void {
    const cleanName = this.name().trim();
    const cleanRoom = this.room().trim();

    if (!cleanName || !cleanRoom) {
      this.joinError.set('Provide both name and room code.');
      return;
    }

    this.name.set(cleanName);
    this.room.set(cleanRoom);
    this.joinError.set('');

    this.ensureSocket();
    this.socket?.emit('joinRoom', cleanRoom, cleanName);

    this.screen.set('quiz');
    this.status.set('Joining room...');
  }

  protected submitAnswer(index: number): void {
    if (this.isSubmitting() || this.winner()) {
      return;
    }

    this.selectedAnswer.set(index);
    this.isSubmitting.set(true);
    this.socket?.emit('submitAnswer', this.room(), index);
  }

  protected resetToJoin(): void {
    this.stopTimer();
    this.screen.set('join');
    this.question.set('Waiting for next question...');
    this.answers.set([]);
    this.selectedAnswer.set(null);
    this.timeLeft.set(0);
    this.lastResult.set(null);
    this.winner.set(null);
    this.scores.set([]);
    this.isSubmitting.set(false);
  }

  ngOnDestroy(): void {
    this.stopTimer();
    this.socket?.disconnect();
  }

  private ensureSocket(): void {
    if (this.socket) {
      return;
    }

    const socketUrl = `${window.location.protocol}//${window.location.hostname}:5001`;
    this.socket = io(socketUrl);

    this.socket.on('connect', () => {
      this.status.set('Connected');
    });

    this.socket.on('disconnect', () => {
      this.status.set('Disconnected');
    });

    this.socket.on('message', (message: string) => {
      this.status.set(message);
    });

    this.socket.on('newQuestion', (payload: NewQuestion) => {
      this.winner.set(null);
      this.lastResult.set(null);
      this.question.set(payload.question);
      this.answers.set(payload.answers);
      this.selectedAnswer.set(null);
      this.isSubmitting.set(false);
      this.startTimer(payload.timer);
    });

    this.socket.on('answerResult', (payload: AnswerResult) => {
      this.lastResult.set(payload);
      this.scores.set(payload.scores);
      this.isSubmitting.set(false);
      this.stopTimer();
    });

    this.socket.on('gameOver', (payload: { winner: string }) => {
      this.winner.set(payload.winner);
      this.stopTimer();
    });
  }

  private startTimer(seconds: number): void {
    this.stopTimer();
    this.timeLeft.set(seconds);

    this.countdownId = setInterval(() => {
      const next = this.timeLeft() - 1;
      this.timeLeft.set(next > 0 ? next : 0);
      if (next <= 0) {
        this.stopTimer();
      }
    }, 1000);
  }

  private stopTimer(): void {
    if (!this.countdownId) {
      return;
    }

    clearInterval(this.countdownId);
    this.countdownId = null;
  }
}
