"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";

type SeatRow = {
  id: string;
  player_name: string;
  table_number: number;
  seat_number: number;
  created_at: string;
};

function allSeats() {
  const seats: { table_number: number; seat_number: number }[] = [];
  for (let table_number = 1; table_number <= 6; table_number++) {
    for (let seat_number = 1; seat_number <= 10; seat_number++) {
      seats.push({ table_number, seat_number });
    }
  }
  return seats;
}

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [playerName, setPlayerName] = useState("");
  const [rows, setRows] = useState<SeatRow[]>([]);
  const [message, setMessage] = useState("Введите имя игрока и нажмите «Выдать место»");
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    loadSeats();

    const channel = supabase
      .channel("seats-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "seats" }, () => {
        loadSeats();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  async function signIn() {
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setRows([]);
  }

  async function loadSeats() {
    const { data, error } = await supabase
      .from("seats")
      .select("*")
      .order("table_number", { ascending: true })
      .order("seat_number", { ascending: true });

    if (error) {
      setError(error.message);
      return;
    }

    setRows((data ?? []) as SeatRow[]);
  }

  const freeSeats = useMemo(() => {
    const used = new Set(rows.map((r) => `${r.table_number}-${r.seat_number}`));
    return allSeats().filter((s) => !used.has(`${s.table_number}-${s.seat_number}`));
  }, [rows]);

  async function assignSeat() {
    setError("");
    const name = playerName.trim();

    if (!name) {
      setError("Введите имя игрока");
      return;
    }

    if (freeSeats.length === 0) {
      setError("Свободных мест больше нет");
      return;
    }

    const chosen = randomItem(freeSeats);

    const { data, error } = await supabase
      .from("seats")
      .insert({
        player_name: name,
        table_number: chosen.table_number,
        seat_number: chosen.seat_number
      })
      .select()
      .single();

    if (error) {
      setError(error.message);
      return;
    }

    setPlayerName("");
    setMessage(`${name}\nСтол ${data.table_number} · Место ${data.seat_number}`);
    await loadSeats();
  }

  async function removeSeat(id: string) {
    if (!confirm("Удалить игрока и освободить место?")) return;
    const { error } = await supabase.from("seats").delete().eq("id", id);
    if (error) setError(error.message);
    await loadSeats();
  }

  async function resetTournament() {
    if (!confirm("Точно сбросить всю рассадку турнира?")) return;
    const { error } = await supabase.from("seats").delete().neq("id", "00000000-0000-0000-0000-000000000000");
    if (error) setError(error.message);
    setMessage("Турнир сброшен");
    await loadSeats();
  }

  function copyTelegram() {
    if (!rows.length) {
      alert("Пока нет рассадки");
      return;
    }

    const sorted = [...rows].sort((a, b) => a.table_number - b.table_number || a.seat_number - b.seat_number);
    let text = "🦁 PRIDE | Рассадка\n\n";

    for (let table = 1; table <= 6; table++) {
      const players = sorted.filter((r) => r.table_number === table);
      if (players.length) {
        text += `Стол ${table}\n`;
        players.forEach((r) => {
          text += `Место ${r.seat_number} — ${r.player_name}\n`;
        });
        text += "\n";
      }
    }

    navigator.clipboard.writeText(text).then(() => alert("Список скопирован"));
  }

  if (authLoading) {
    return <div className="wrap"><div className="card login">Загрузка...</div></div>;
  }

  if (!user) {
    return (
      <div className="wrap">
        <div className="hero">
          <h1>PRIDE POKER CLUB</h1>
          <div className="sub">Вход администратора</div>
        </div>

        <div className="card login">
          <label>Email</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@pridepoker.ru" />

          <label>Пароль</label>
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Пароль" />

          <button className="btn primary" onClick={signIn}>Войти</button>
          {error && <div className="result err">{error}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="hero">
        <h1>PRIDE POKER CLUB</h1>
        <div className="sub">Рандомайзер рассадки 6 столов × 10 мест</div>
      </div>

      <div className="topbar">
        <button className="smallbtn" onClick={signOut}>Выйти</button>
      </div>

      <div className="grid">
        <div className="card">
          <label>Имя игрока</label>
          <input
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && assignSeat()}
            placeholder="Например: Яна Х"
          />

          <button className="btn primary" onClick={assignSeat}>🎲 Выдать место</button>
          <button className="btn secondary" onClick={copyTelegram}>Скопировать для Telegram</button>
          <button className="btn secondary" onClick={() => window.print()}>Печать рассадки</button>
          <button className="btn danger" onClick={resetTournament}>Сбросить турнир</button>

          <div className="result">
            {message.includes("\n") ? (
              <>
                <div className="player">{message.split("\n")[0]}</div>
                <div className="big">{message.split("\n")[1]}</div>
                <div className="meta">Место закреплено. Повторно оно не выпадет.</div>
              </>
            ) : (
              <div className="meta">{message}</div>
            )}
            {error && <div className="err" style={{ marginTop: 10 }}>{error}</div>}
          </div>

          <div className="stats">
            <div className="stat"><b>{rows.length}</b>Занято</div>
            <div className="stat"><b>{60 - rows.length}</b>Свободно</div>
            <div className="stat"><b>60</b>Всего</div>
          </div>
        </div>

        <div className="card">
          <h2 style={{ marginTop: 0, color: "var(--gold2)" }}>Текущая рассадка</h2>

          <div className="tables">
            {[1, 2, 3, 4, 5, 6].map((table) => (
              <div className="table" key={table}>
                <h3>Стол {table}</h3>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((seat) => {
                  const found = rows.find((r) => r.table_number === table && r.seat_number === seat);
                  return (
                    <div className={`seat ${found ? "occupied" : "empty"}`} key={seat}>
                      <span>Место {seat}</span>
                      <span>{found ? found.player_name : "свободно"}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="list">
            {!rows.length && <div className="meta">Пока нет выданных мест</div>}
            {rows.map((r) => (
              <div className="row" key={r.id}>
                <div>{r.player_name}</div>
                <div>Стол {r.table_number}</div>
                <div>Место {r.seat_number}</div>
                <button className="x" onClick={() => removeSeat(r.id)}>×</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
