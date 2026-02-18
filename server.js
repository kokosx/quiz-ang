const path = require("path");
const fs = require("fs");
const http = require("http");
const express = require("express");
const socketio = require("socket.io");
const cors = require("cors");

const app = express();
const server = http.createServer(app);
app.use(cors());

const io = socketio(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

const quizPath = path.join(__dirname, "quiz.json");
let quiz = JSON.parse(fs.readFileSync(quizPath));

const rooms = {};

io.on("connection", (socket) => {
  console.log("a user connected: ");

  socket.on("joinRoom", (room, name) => {
    socket.join(room);
    io.to(room).emit("message", `${name} has joined the game!`);

    if (!rooms[room]) {
      rooms[room] = {
        players: [],
        currentQuestion: null,
        correctAnswer: null,
        questionTimeout: true,
        shouldAskNewQuestion: true,
      };
    }
    rooms[room].players.push({ id: socket.id, name });
    console.log(rooms);

    if (!rooms[room].currentQuestion) {
      askNewQuestion(room);
    }
  });
  socket.on("submitAnswer", (room, answerIndex) => {
    const currentPlayer = rooms[room].players.find(
      (player) => player.id === socket.id,
    );
    if (currentPlayer) {
      const correctAnswer = rooms[room].correctAnswer;
      const isCorrect = correctAnswer !== null && correctAnswer === answerIndex;
      currentPlayer.score = isCorrect
        ? (currentPlayer.score || 0) + 1
        : (currentPlayer.score || 0) - 1;

      clearTimeout(rooms[room].questionTimeout);

      io.to(room).emit("answerResult", {
        playerName: currentPlayer.name,
        isCorrect,
        correctAnswer,
        scores: rooms[room].players.map((player) => ({
          name: player.name,
          score: player.score || 0,
        })),
      });
      const winningThreshold = 5;
      const winner = rooms[room].players.find(
        (player) => (player.score || 0) >= winningThreshold,
      );
      if (winner) {
        io.to(room).emit("gameOver", { winner: winner.name });
        delete rooms[room];
      } else {
        askNewQuestion(room);
      }
    }
  });
  socket.on("disconnect", () => {
    for (const room in rooms) {
      rooms[room].players = rooms[room].player.filter(
        (player) => player.id !== socket.id,
      );
    }
  });
  console.log(`a user disconnected.`);
});

function askNewQuestion(room) {
  if (rooms[room].players.length === 0) {
    clearTimeout(rooms[room].questionTimeout);
    delete rooms[room];
    return;
  }
  const randomIndex = Math.floor(Math.random() * quiz.length);
  console.log(randomIndex);
  const question = quiz[randomIndex];
  rooms[room].currentQuestion = question.question;
  console.log(rooms);

  const correctAnswerIndex = question.answers.findIndex(
    (answer) => answer.correct,
  );
  //console.log(correctAnswerIndex);
  rooms[room].correctAnswer = correctAnswerIndex;
  io.to(room).emit("newQuestion", {
    question: question.question,
    answers: question.answers.map((answer) => answer.text),
    timer: 10,
  });
  rooms[room].questionTimeout = setTimeout(() => {
    io.to(room).emit("answerResult", {
      playerName: "no one",
      isCorrect: false,
      correctAnswer: rooms[room].correctAnswer,
      scores: rooms[room].players.map((player) => ({
        name: player.name,
        score: player.score || 0,
      })),
    });
    askNewQuestion(room);
  }, 10000);
  //console.log(question.question, question.answers.map((answer) => answer.text));
}

const PORT = process.env.PORT || 5001;

server.listen(PORT, () => {
  console.log(`server running at port ${PORT}`);
});
