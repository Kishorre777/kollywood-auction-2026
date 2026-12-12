
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

type DatabasePlayer = {
  id: string;
  user_id: string;
  display_name: string;
  house_name: string;
  budget: number;
  created_at: string;
};

type AuctionState = {
  current_room_movie_id: string | null;
  current_bid: number;
  current_bidder: string | null;
  timer_seconds: number;
  ends_at: string | null;
  round: number;
  phase: string;
  result_status: string | null;
  result_player_id: string | null;
  result_price: number | null;
  result_until: string | null;
};

type ActiveMovie = {
  id: string;
  movie_id: string;
  title: string;
  year: number;
  genre: string;
  game_rating: number;
  category: string;
  base_price: number;
  status: string;
};

type PortfolioItem = {
  title: string;
  price: number;
};

const PLAYER_COLORS = [
  "#EF5350",
  "#42A5F5",
  "#66BB6A",
  "#AB47BC",
  "#FFA726",
  "#EC407A",
  "#26A69A",
  "#7E9BCE",
  "#D4B832",
  "#A1887F",
];

function playerColor(index: number): string {
  return PLAYER_COLORS[index % PLAYER_COLORS.length];
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === "object" && error !== null && "message" in error) {
    return String(error.message);
  }

  return JSON.stringify(error);
}

export default function Home() {
  const [tab, setTab] = useState<"auction" | "teams" | "rules">("auction");

  const [myName, setMyName] = useState("Producer 1");
  const [houseName, setHouseName] = useState("My Productions");
  const [room, setRoom] = useState("");

  const [dbRoomCode, setDbRoomCode] = useState("");
  const [dbRoomId, setDbRoomId] = useState<string | null>(null);
  const [dbHostId, setDbHostId] = useState<string | null>(null);
  const [dbMyPlayerId, setDbMyPlayerId] = useState<string | null>(null);

  const [dbPlayers, setDbPlayers] = useState<DatabasePlayer[]>([]);
  const [portfoliosByPlayer, setPortfoliosByPlayer] = useState<
    Record<string, PortfolioItem[]>
  >({});

  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState("lobby");

  const [auctionState, setAuctionState] = useState<AuctionState | null>(null);
  const [activeMovie, setActiveMovie] = useState<ActiveMovie | null>(null);

  const [timerInput, setTimerInput] = useState("20");
  const [currentTime, setCurrentTime] = useState(Date.now());

  const [roomLoading, setRoomLoading] = useState(false);
  const [endingAuction, setEndingAuction] = useState(false);
  const [startingAuction, setStartingAuction] = useState(false);
  const [bidding, setBidding] = useState(false);
  const [changingTimer, setChangingTimer] = useState(false);

  const [joined, setJoined] = useState(false);
  const [notice, setNotice] = useState(
    "Sign in and create a room or join your friends."
  );

  const settlementKeyRef = useRef("");
  const advanceKeyRef = useRef("");

  const isHost = Boolean(
    joined && authUserId && dbHostId && authUserId === dbHostId
  );

  const myPlayer = dbPlayers.find(
    (player) => player.user_id === authUserId
  );

  const myPortfolio = myPlayer
    ? portfoliosByPlayer[myPlayer.id] || []
    : [];

  const currentBidder = dbPlayers.find(
    (player) => player.id === auctionState?.current_bidder
  );

  const resultPlayer = dbPlayers.find(
    (player) => player.id === auctionState?.result_player_id
  );

  const myPlayerIndex = dbPlayers.findIndex(
    (player) => player.user_id === authUserId
  );

  const leaderboard = useMemo(
    () => [...dbPlayers].sort((a, b) => b.budget - a.budget),
    [dbPlayers]
  );

  const remainingSeconds =
    auctionState?.ends_at
      ? Math.max(
          0,
          Math.ceil(
            (new Date(auctionState.ends_at).getTime() - currentTime) / 1000
          )
        )
      : 0;

  const resultSeconds =
    auctionState?.result_until
      ? Math.max(
          0,
          Math.ceil(
            (new Date(auctionState.result_until).getTime() - currentTime) /
              1000
          )
        )
      : 0;

  const displayBid =
    auctionState && auctionState.current_bid > 0
      ? Number(auctionState.current_bid)
      : Number(activeMovie?.base_price || 0);

  function leaveRoomScreen(message: string) {
    setJoined(false);
    setDbRoomId(null);
    setDbRoomCode("");
    setDbHostId(null);
    setDbMyPlayerId(null);
    setDbPlayers([]);
    setPortfoliosByPlayer({});
    setAuctionState(null);
    setActiveMovie(null);
    setRoomStatus("lobby");
    setRoom("");
    setNotice(message);
  }

  async function ensureAuthentication() {
    const client = supabase;
    if (!client) {
      throw new Error("Supabase configuration is missing.");
    }

    const {
      data: { session },
      error: sessionError,
    } = await client.auth.getSession();

    if (sessionError) throw sessionError;

    if (session) {
      setAuthUserId(session.user.id);
      return session.user.id;
    }

    const { data, error } = await client.auth.signInAnonymously();

    if (error) throw error;
    if (!data.user) throw new Error("No user identity returned.");

    setAuthUserId(data.user.id);
    return data.user.id;
  }

  const refreshAuctionData = useCallback(
    async (roomId: string, userId: string) => {
      const client = supabase;
      if (!client) throw new Error("Supabase is not configured.");

      const [playersResult, roomResult, auctionResult] = await Promise.all([
        client
          .from("players")
          .select("*")
          .eq("room_id", roomId)
          .order("created_at", { ascending: true }),

        client
          .from("rooms")
          .select("status")
          .eq("id", roomId)
          .single(),

        client
          .from("auction_state")
          .select("*")
          .eq("room_id", roomId)
          .maybeSingle(),
      ]);

      if (playersResult.error) throw playersResult.error;
      if (roomResult.error) throw roomResult.error;
      if (auctionResult.error) throw auctionResult.error;

      const players = (playersResult.data || []) as DatabasePlayer[];

      setDbPlayers(players);
      setRoomStatus(roomResult.data.status);

      const ownPlayer = players.find(
        (player) => player.user_id === userId
      );

      setDbMyPlayerId(ownPlayer?.id || null);

      const state = auctionResult.data as AuctionState | null;
      setAuctionState(state);

      if (state?.current_room_movie_id) {
        const { data: lot, error: lotError } = await client
          .from("room_movies")
          .select("*")
          .eq("id", state.current_room_movie_id)
          .single();

        if (lotError) throw lotError;

        const { data: movie, error: movieError } = await client
          .from("movies")
          .select("*")
          .eq("id", lot.movie_id)
          .single();

        if (movieError) throw movieError;

        setActiveMovie({
          id: lot.id,
          movie_id: lot.movie_id,
          title: movie.title,
          year: movie.year,
          genre: movie.genre,
          game_rating: movie.game_rating,
          category: lot.category,
          base_price: Number(lot.base_price),
          status: lot.status,
        });
      } else {
        setActiveMovie(null);
      }

      // Fetch every player's portfolio in this room.
      const { data: portfolioRows, error: portfolioError } = await client
        .from("portfolios")
        .select("player_id, room_movie_id, price")
        .eq("room_id", roomId);

      if (portfolioError) throw portfolioError;

      const portfolioData = portfolioRows || [];

      const lotIds = Array.from(
  new Set(portfolioData.map((item) => item.room_movie_id))
);

      let lots: { id: string; movie_id: string }[] = [];

      if (lotIds.length > 0) {
        const { data, error } = await client
          .from("room_movies")
          .select("id, movie_id")
          .in("id", lotIds);

        if (error) throw error;
        lots = data || [];
      }

      const movieIds = Array.from(
  new Set(lots.map((lot) => lot.movie_id))
);

      let movieRows: { id: string; title: string }[] = [];

      if (movieIds.length > 0) {
        const { data, error } = await client
          .from("movies")
          .select("id, title")
          .in("id", movieIds);

        if (error) throw error;
        movieRows = data || [];
      }

      const allPortfolios: Record<string, PortfolioItem[]> = {};

      for (const player of players) {
        allPortfolios[player.id] = [];
      }

      for (const item of portfolioData) {
        const lot = lots.find(
          (entry) => entry.id === item.room_movie_id
        );

        const movie = movieRows.find(
          (entry) => entry.id === lot?.movie_id
        );

        if (!allPortfolios[item.player_id]) {
          allPortfolios[item.player_id] = [];
        }

        allPortfolios[item.player_id].push({
          title: movie?.title || "Movie",
          price: Number(item.price),
        });
      }

      setPortfoliosByPlayer(allPortfolios);
    },
    []
  );

  async function createDatabaseRoom() {
    if (!supabase) {
      setNotice("Supabase configuration is missing.");
      return;
    }

    if (!myName.trim() || !houseName.trim()) {
      setNotice("Enter your producer name and production house name.");
      return;
    }

    setRoomLoading(true);
    setNotice("Creating your room...");

    try {
      const userId = await ensureAuthentication();

      const { data: code, error } = await supabase.rpc("create_room", {
        p_name: myName.trim(),
        p_house: houseName.trim(),
      });

      if (error) throw error;

      const generatedCode = String(code);

      const { data: roomData, error: roomError } = await supabase
        .from("rooms")
        .select("id, code, host_id")
        .eq("code", generatedCode)
        .single();

      if (roomError) throw roomError;

      setDbRoomId(roomData.id);
      setDbRoomCode(roomData.code);
      setDbHostId(roomData.host_id);
      setRoom(roomData.code);

      await refreshAuctionData(roomData.id, userId);

      setJoined(true);
      setNotice(
        "Room created successfully! Share code " +
          roomData.code +
          " with your friends."
      );
    } catch (error) {
      setNotice("Room creation failed: " + getErrorMessage(error));
    } finally {
      setRoomLoading(false);
    }
  }

  async function joinDatabaseRoom() {
    if (!supabase) {
      setNotice("Supabase configuration is missing.");
      return;
    }

    if (!myName.trim() || !houseName.trim() || !room.trim()) {
      setNotice("Enter your name, house name and room code.");
      return;
    }

    setRoomLoading(true);
    setNotice("Joining room...");

    try {
      const userId = await ensureAuthentication();
      const roomCode = room.trim().toUpperCase();

      const { error: joinError } = await supabase.rpc("join_room", {
        p_code: roomCode,
        p_name: myName.trim(),
        p_house: houseName.trim(),
      });

      if (joinError && !joinError.message.includes("already joined")) {
        throw joinError;
      }

      const { data: roomData, error: roomError } = await supabase
        .from("rooms")
        .select("id, code, host_id")
        .eq("code", roomCode)
        .single();

      if (roomError) throw roomError;

      const { data: membership, error: membershipError } = await supabase
        .from("players")
        .select("id")
        .eq("room_id", roomData.id)
        .eq("user_id", userId)
        .maybeSingle();

      if (membershipError) throw membershipError;
      if (!membership) {
        throw new Error("Your membership could not be verified.");
      }

      setDbRoomId(roomData.id);
      setDbRoomCode(roomData.code);
      setDbHostId(roomData.host_id);
      setRoom(roomData.code);

      await refreshAuctionData(roomData.id, userId);

      setJoined(true);
      setNotice("Successfully joined room " + roomData.code);
    } catch (error) {
      setNotice("Room joining failed: " + getErrorMessage(error));
    } finally {
      setRoomLoading(false);
    }
  }

  // Listen for live database updates.
  useEffect(() => {
    const client = supabase;
    if (!client || !joined || !dbRoomId || !authUserId) return;

    const roomId = dbRoomId;
    const userId = authUserId;
    let active = true;

    const refresh = async () => {
      if (!active) return;

      try {
        const { data: membership, error: membershipError } = await client
          .from("players")
          .select("id")
          .eq("room_id", roomId)
          .eq("user_id", userId)
          .maybeSingle();

        if (!active) return;

        if (!membership && !membershipError) {
          leaveRoomScreen("This room has ended or you were removed.");
          return;
        }

        if (membershipError) {
          console.error("Membership check:", membershipError.message);
          return;
        }

        await refreshAuctionData(roomId, userId);
      } catch (error) {
        console.error("Room refresh:", getErrorMessage(error));
      }
    };

    const channel = client
      .channel(`auction-room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "players",
          filter: `room_id=eq.${roomId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "auction_state",
          filter: `room_id=eq.${roomId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_movies",
          filter: `room_id=eq.${roomId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rooms",
          filter: `id=eq.${roomId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "portfolios",
          filter: `room_id=eq.${roomId}`,
        },
        refresh
      )
      .subscribe();

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [dbRoomId, joined, authUserId, refreshAuctionData]);

  // Update countdown display.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentTime(Date.now());
    }, 250);

    return () => window.clearInterval(interval);
  }, []);

  // Settle the current movie when bidding time expires.
  useEffect(() => {
    const client = supabase;
    if (
      !client ||
      !joined ||
      roomStatus !== "live" ||
      auctionState?.phase !== "bidding" ||
      !auctionState.current_room_movie_id ||
      !auctionState.ends_at
    ) {
      return;
    }

    const key =
      auctionState.current_room_movie_id + ":" + auctionState.ends_at;

    if (currentTime < new Date(auctionState.ends_at).getTime()) return;
    if (settlementKeyRef.current === key) return;

    settlementKeyRef.current = key;

    void client
      .rpc("settle_current_lot", { p_room_code: dbRoomCode })
      .then(async ({ error }) => {
        if (error) {
          console.error("Auction settlement:", error.message);
          settlementKeyRef.current = "";
          return;
        }

        if (dbRoomId && authUserId) {
          await refreshAuctionData(dbRoomId, authUserId);
        }
      }, (error) => {
        console.error("Settlement request:", getErrorMessage(error));
        settlementKeyRef.current = "";
      });
  }, [
    currentTime,
    joined,
    roomStatus,
    auctionState,
    dbRoomCode,
    dbRoomId,
    authUserId,
    refreshAuctionData,
  ]);

  // Automatically advance after the five-second result announcement.
  useEffect(() => {
    const client = supabase;
    if (
      !client ||
      !joined ||
      roomStatus !== "live" ||
      auctionState?.phase !== "result" ||
      !auctionState.result_until
    ) {
      return;
    }

    const key =
      auctionState.current_room_movie_id + ":" + auctionState.result_until;

    if (currentTime < new Date(auctionState.result_until).getTime()) return;
    if (advanceKeyRef.current === key) return;

    advanceKeyRef.current = key;

    void client
      .rpc("advance_to_next_lot", { p_room_code: dbRoomCode })
      .then(async ({ error }) => {
        if (error) {
          console.error("Next movie:", error.message);
          advanceKeyRef.current = "";
          return;
        }

        settlementKeyRef.current = "";
        advanceKeyRef.current = "";

        if (dbRoomId && authUserId) {
          await refreshAuctionData(dbRoomId, authUserId);
        }
      }, (error) => {
        console.error("Advance request:", getErrorMessage(error));
        advanceKeyRef.current = "";
      });
  }, [
    currentTime,
    joined,
    roomStatus,
    auctionState,
    dbRoomCode,
    dbRoomId,
    authUserId,
    refreshAuctionData,
  ]);

  async function handleStartAuction() {
    if (!supabase || !isHost) return;

    const seconds = Number(timerInput);

    if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300) {
      setNotice("Choose a timer between 5 and 300 seconds.");
      return;
    }

    setStartingAuction(true);
    setNotice("Starting auction...");

    try {
      const { error } = await supabase.rpc("start_auction", {
        p_code: dbRoomCode,
        p_timer_seconds: seconds,
      });

      if (error) throw error;

      settlementKeyRef.current = "";
      advanceKeyRef.current = "";

      if (dbRoomId && authUserId) {
        await refreshAuctionData(dbRoomId, authUserId);
      }

      setNotice("Auction started! Good luck, producers.");
    } catch (error) {
      setNotice("Could not start auction: " + getErrorMessage(error));
    } finally {
      setStartingAuction(false);
    }
  }

  async function handlePlaceBid() {
    if (!supabase || !joined || !activeMovie) return;

    setBidding(true);
    setNotice("Placing your bid...");

    try {
      const { data, error } = await supabase.rpc("place_bid", {
        p_room_code: dbRoomCode,
      });

      if (error) throw error;

      if (dbRoomId && authUserId) {
        await refreshAuctionData(dbRoomId, authUserId);
      }

      setNotice("Your bid of ₹" + Number(data).toFixed(1) + " Cr is active!");
    } catch (error) {
      setNotice("Bid rejected: " + getErrorMessage(error));
    } finally {
      setBidding(false);
    }
  }

  async function handleChangeTimer() {
    if (!supabase || !isHost) return;

    const seconds = Number(timerInput);

    if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300) {
      setNotice("Choose a timer between 5 and 300 seconds.");
      return;
    }

    setChangingTimer(true);

    try {
      const { error } = await supabase.rpc("set_auction_timer", {
        p_room_code: dbRoomCode,
        p_timer_seconds: seconds,
      });

      if (error) throw error;

      if (dbRoomId && authUserId) {
        await refreshAuctionData(dbRoomId, authUserId);
      }

      setNotice("Bidding timer updated to " + seconds + " seconds.");
    } catch (error) {
      setNotice("Could not change timer: " + getErrorMessage(error));
    } finally {
      setChangingTimer(false);
    }
  }

  async function handleRefreshPlayers() {
    if (!dbRoomId || !authUserId) return;

    try {
      await refreshAuctionData(dbRoomId, authUserId);
      setNotice("Room information refreshed.");
    } catch (error) {
      setNotice("Could not refresh: " + getErrorMessage(error));
    }
  }

  async function handleEndAuction() {
    if (!supabase || !dbRoomCode || !isHost) {
      setNotice("Only the host can end this room.");
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to end this room?\n\n" +
        "All players, bids, portfolios and room data will be permanently deleted.\n\n" +
        "This action cannot be undone."
    );

    if (!confirmed) return;

    setEndingAuction(true);
    setNotice("Ending room and deleting its data...");

    try {
      const { error } = await supabase.rpc("end_auction", {
        p_code: dbRoomCode,
      });

      if (error) throw error;

      leaveRoomScreen(
        "Room ended successfully. All room data has been deleted. You can create a new room."
      );
    } catch (error) {
      setNotice("Could not end room: " + getErrorMessage(error));
    } finally {
      setEndingAuction(false);
    }
  }

  return (
    <main className="container">
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 26,
        }}
      >
        <div>
          <div
            className="gold"
            style={{
              fontWeight: 900,
              letterSpacing: 3,
              fontSize: 12,
            }}
          >
            THE BATTLE OF PRODUCERS
          </div>

          <h1 style={{ fontSize: 34, margin: "6px 0" }}>
            KOLLYWOOD <span className="gold">AUCTION 2026</span>
          </h1>

          <div className="muted">
            Build your dream Tamil cinema production house.
          </div>
        </div>

        <div className="panel" style={{ textAlign: "right" }}>
          <div className="muted" style={{ fontSize: 12 }}>
            ROOM CODE
          </div>
          <div
            className="gold"
            style={{
              fontSize: 24,
              fontWeight: 900,
              letterSpacing: 4,
            }}
          >
            {dbRoomCode || "------"}
          </div>
          <div className="muted" style={{ fontSize: 11 }}>
            {dbRoomCode ? `${dbPlayers.length}/10 players` : "No room joined"}
          </div>
        </div>
      </header>

      {!joined && (
        <section
          className="panel"
          style={{
            marginBottom: 18,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))",
            gap: 12,
            alignItems: "end",
          }}
        >
          <label>
            <span className="muted">Your producer name</span>
            <input
              className="input"
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              placeholder="Your name"
              maxLength={30}
            />
          </label>

          <label>
            <span className="muted">Production house name</span>
            <input
              className="input"
              value={houseName}
              onChange={(e) => setHouseName(e.target.value)}
              placeholder="Your studio name"
              maxLength={40}
            />
          </label>

          <button
            className="btn"
            onClick={createDatabaseRoom}
            disabled={roomLoading}
          >
            {roomLoading ? "Please wait..." : "Create Room"}
          </button>

          <label>
            <span className="muted">Enter friend's room code</span>
            <input
              className="input"
              value={room}
              onChange={(e) => setRoom(e.target.value.toUpperCase())}
              placeholder="Example: A1B2C3"
              maxLength={6}
            />
          </label>

          <button
            className="btn2"
            onClick={joinDatabaseRoom}
            disabled={roomLoading}
          >
            {roomLoading ? "Please wait..." : "Join Room"}
          </button>
        </section>
      )}

      <div className="notice" style={{ marginBottom: 18 }}>
        {notice}
      </div>

      {authUserId && (
        <section className="panel" style={{ marginBottom: 18 }}>
          <div className="gold" style={{ fontWeight: 800 }}>
            Supabase authentication successful
          </div>
          <div className="muted" style={{ marginTop: 6 }}>
            Your player ID: {authUserId}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
            {joined
              ? "You are connected to a database room."
              : "You have not joined a database room yet."}
          </div>
        </section>
      )}

      {joined && (
        <section className="panel" style={{ marginBottom: 18 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div>
              <h3 style={{ margin: 0 }}>Your Room: {dbRoomCode}</h3>
              <div className="muted" style={{ fontSize: 12 }}>
                Share this code with your friends.
              </div>
              {isHost && (
                <div className="gold" style={{ fontSize: 12, marginTop: 5 }}>
                  You are the host.
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                className="btn2"
                onClick={handleRefreshPlayers}
                disabled={roomLoading || endingAuction}
              >
                Refresh
              </button>

              {isHost && (
                <button
                  className="btn2"
                  onClick={handleEndAuction}
                  disabled={endingAuction || roomLoading}
                  style={{ borderColor: "#ef4444", color: "#ef4444" }}
                >
                  {endingAuction ? "Ending Room..." : "End Auction"}
                </button>
              )}
            </div>
          </div>

          <div className="grid" style={{ marginTop: 16 }}>
            {dbPlayers.map((player, index) => {
              const color = playerColor(index);

              return (
                <div
                  className="player"
                  key={player.id}
                  style={{
                    borderTop: `3px solid ${color}`,
                  }}
                >
                  <div style={{ color, fontWeight: 900 }}>
                    Player {index + 1}
                    {player.user_id === dbHostId ? " · HOST" : ""}
                  </div>
                  <div style={{ color, fontWeight: 800 }}>
                    {player.display_name}
                  </div>
                  <div className="muted">{player.house_name}</div>
                  <div className="stat">
                    ₹{Number(player.budget).toFixed(1)} Cr
                  </div>
                </div>
              );
            })}
          </div>

          <div className="muted" style={{ marginTop: 12, fontSize: 12 }}>
            {dbPlayers.length === 10
              ? "All 10 production houses have joined."
              : `${10 - dbPlayers.length} player slots remaining.`}
          </div>
        </section>
      )}

      <nav
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 18,
        }}
      >
        {(["auction", "teams", "rules"] as const).map((t) => (
          <button
            key={t}
            className={tab === t ? "btn" : "btn2"}
            onClick={() => setTab(t)}
          >
            {t === "auction"
              ? "Live Auction"
              : t === "teams"
                ? "Production Houses"
                : "Rules"}
          </button>
        ))}
      </nav>

      {tab === "auction" && (
        <div
          className="grid"
          style={{
            gridTemplateColumns: "minmax(0,1.7fr) minmax(260px,1fr)",
          }}
        >
          <section className="panel">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span className="pill">
                {roomStatus === "live"
                  ? auctionState?.phase === "result"
                    ? "RESULT ANNOUNCEMENT"
                    : "LIVE AUCTION"
                  : roomStatus === "finished"
                    ? "AUCTION FINISHED"
                    : "AUCTION LOBBY"}
              </span>

              {activeMovie && (
                <span className="pill">
                  {activeMovie.year} · {activeMovie.genre}
                </span>
              )}
            </div>

            {roomStatus === "lobby" && (
              <div style={{ marginTop: 22 }}>
                <h2>Auction is ready to begin</h2>
                <p className="muted">
                  The host can start the auction whenever the players are ready.
                  You do not need to wait for all 10 players.
                </p>

                {isHost ? (
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      flexWrap: "wrap",
                      alignItems: "end",
                      marginTop: 18,
                    }}
                  >
                    <label>
                      <span className="muted">Bidding timer (seconds)</span>
                      <input
                        className="input"
                        type="number"
                        min={5}
                        max={300}
                        value={timerInput}
                        onChange={(e) => setTimerInput(e.target.value)}
                      />
                    </label>

                    <button
                      className="btn"
                      onClick={handleStartAuction}
                      disabled={startingAuction}
                    >
                      {startingAuction ? "Starting..." : "Start Auction"}
                    </button>
                  </div>
                ) : (
                  <p className="gold">Waiting for the host to start...</p>
                )}
              </div>
            )}

            {roomStatus === "live" && activeMovie && auctionState && (
              <>
                <div className="movie-poster" style={{ marginTop: 16 }}>
                  {activeMovie.title}
                </div>

                <h2 style={{ fontSize: 28, marginBottom: 4 }}>
                  {activeMovie.title}
                </h2>

                <div className="muted">
                  {activeMovie.category} · Game rating{" "}
                  {activeMovie.game_rating}/100
                </div>

                {auctionState.phase === "result" ? (
                  <div
                    style={{
                      marginTop: 24,
                      padding: 24,
                      textAlign: "center",
                      borderRadius: 14,
                      border:
                        auctionState.result_status === "sold"
                          ? "2px solid #22c55e"
                          : "2px solid #ef4444",
                      background:
                        auctionState.result_status === "sold"
                          ? "rgba(34,197,94,0.10)"
                          : "rgba(239,68,68,0.10)",
                    }}
                  >
                    {auctionState.result_status === "sold" ? (
                      <>
                        <div
                          style={{
                            fontSize: 15,
                            fontWeight: 900,
                            color: "#22c55e",
                            letterSpacing: 3,
                          }}
                        >
                          🎉 MOVIE SOLD!
                        </div>

                        <h2 style={{ fontSize: 27, margin: "14px 0" }}>
                          {activeMovie.title}
                        </h2>

                        <div className="muted">SOLD TO</div>

                        <div
                          style={{
                            fontSize: 23,
                            fontWeight: 900,
                            color: playerColor(
                              dbPlayers.findIndex(
                                (p) => p.id === auctionState.result_player_id
                              )
                            ),
                            marginTop: 6,
                          }}
                        >
                          {resultPlayer?.house_name || "Winning Production House"}
                        </div>

                        <div
                          style={{
                            fontSize: 16,
                            marginTop: 5,
                            fontWeight: 700,
                          }}
                        >
                          {resultPlayer?.display_name || "Winning producer"}
                        </div>

                        <div
                          style={{
                            fontSize: 34,
                            fontWeight: 900,
                            color: "#22c55e",
                            marginTop: 14,
                          }}
                        >
                          ₹{Number(auctionState.result_price || 0).toFixed(1)} Cr
                        </div>
                      </>
                    ) : (
                      <>
                        <div
                          style={{
                            fontSize: 15,
                            fontWeight: 900,
                            color: "#ef4444",
                            letterSpacing: 3,
                          }}
                        >
                          MOVIE UNSOLD
                        </div>

                        <h2 style={{ fontSize: 27, margin: "14px 0" }}>
                          {activeMovie.title}
                        </h2>

                        <p className="muted">
                          No valid bids were received for this movie.
                        </p>
                      </>
                    )}

                    <div
                      style={{
                        marginTop: 22,
                        paddingTop: 14,
                        borderTop: "1px solid rgba(148,163,184,0.25)",
                      }}
                    >
                      <div className="muted">
                        NEXT MOVIE STARTING IN
                      </div>
                      <div
                        style={{
                          fontSize: 30,
                          fontWeight: 900,
                          marginTop: 4,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {resultSeconds}s
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      className="grid"
                      style={{
                        gridTemplateColumns: "repeat(2,minmax(0,1fr))",
                        marginTop: 20,
                      }}
                    >
                      <div className="player">
                        <div className="muted">BASE PRICE</div>
                        <div className="stat">
                          ₹{activeMovie.base_price.toFixed(1)} Cr
                        </div>
                      </div>

                      <div className="player">
                        <div className="muted">CURRENT BID</div>
                        <div className="stat gold">
                          ₹{displayBid.toFixed(1)} Cr
                        </div>
                      </div>
                    </div>

                    <div
                      className="player"
                      style={{ marginTop: 12, textAlign: "center" }}
                    >
                      <div className="muted">TIME REMAINING</div>
                      <div
                        className="stat gold"
                        style={{
                          fontSize: 38,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {remainingSeconds}s
                      </div>
                      <div className="muted">
                        {remainingSeconds === 0
                          ? "Settling this movie..."
                          : "Bidding is open"}
                      </div>
                    </div>

                    <div style={{ marginTop: 14 }}>
                      <div className="muted">HIGHEST BIDDER</div>
                      <div
                        style={{
                          fontWeight: 900,
                          color: currentBidder
                            ? playerColor(
                                dbPlayers.findIndex(
                                  (p) => p.id === currentBidder.id
                                )
                              )
                            : "inherit",
                        }}
                      >
                        {currentBidder
                          ? `${currentBidder.house_name} (${currentBidder.display_name})`
                          : "No bids yet"}
                      </div>
                    </div>

                    <button
                      className="btn"
                      onClick={handlePlaceBid}
                      disabled={
                        bidding ||
                        remainingSeconds <= 0 ||
                        !myPlayer ||
                        myPortfolio.length >= 15 ||
                        !activeMovie
                      }
                      style={{ width: "100%", marginTop: 20 }}
                    >
                      {bidding
                        ? "Placing bid..."
                        : `BID ₹${displayBid.toFixed(1)} Cr`}
                    </button>

                    <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                      {auctionState.current_bid > 0
                        ? "Next bid increases by ₹0.5 Cr."
                        : "Your first bid starts at the movie's base price."}
                    </div>

                    {isHost && (
                      <div
                        className="player"
                        style={{
                          marginTop: 20,
                          display: "flex",
                          gap: 10,
                          flexWrap: "wrap",
                          alignItems: "end",
                        }}
                      >
                        <label>
                          <span className="muted">
                            Change timer (5–300 seconds)
                          </span>
                          <input
                            className="input"
                            type="number"
                            min={5}
                            max={300}
                            value={timerInput}
                            onChange={(e) => setTimerInput(e.target.value)}
                          />
                        </label>

                        <button
                          className="btn2"
                          onClick={handleChangeTimer}
                          disabled={changingTimer}
                        >
                          {changingTimer ? "Updating..." : "Update Timer"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {roomStatus === "live" && !activeMovie && (
              <div style={{ marginTop: 20 }}>
                <h2>Loading current movie...</h2>
              </div>
            )}

            {roomStatus === "finished" && (
              <div style={{ marginTop: 22 }}>
                <h2>Auction completed!</h2>
                <p className="muted">
                  There are no more available movies in this auction.
                </p>
              </div>
            )}

            {!joined && (
              <div style={{ marginTop: 22 }}>
                <h2>Welcome, Producer!</h2>
                <p className="muted">
                  Create a room or join your friends to enter the auction.
                </p>
              </div>
            )}
          </section>

          <aside className="panel">
            <h3 style={{ marginTop: 0 }}>Your production house</h3>

            <div className="muted">
              {joined
                ? myPlayer?.house_name || houseName
                : "Join a room to get started"}
            </div>

            {myPlayerIndex >= 0 && (
              <div
                style={{
                  fontWeight: 900,
                  color: playerColor(myPlayerIndex),
                  marginTop: 5,
                }}
              >
                {myPlayer?.display_name}
              </div>
            )}

            <div
              className="grid"
              style={{
                gridTemplateColumns: "1fr 1fr",
                marginTop: 14,
              }}
            >
              <div className="player">
                <div className="muted">BALANCE</div>
                <div className="stat gold">
                  ₹{Number(myPlayer?.budget ?? 150).toFixed(1)} Cr
                </div>
              </div>

              <div className="player">
                <div className="muted">MOVIES</div>
                <div className="stat">{myPortfolio.length}/15</div>
              </div>
            </div>

            <h4>My portfolio</h4>

            {myPortfolio.length === 0 ? (
              <div className="muted">No movies acquired yet.</div>
            ) : (
              myPortfolio.map((item, index) => (
                <div
                  key={`${item.title}-${index}`}
                  style={{
                    padding: "8px 0",
                    borderBottom: "1px solid #293449",
                  }}
                >
                  <div>{item.title}</div>
                  <div className="muted">
                    ₹{item.price.toFixed(1)} Cr
                  </div>
                </div>
              ))
            )}
          </aside>
        </div>
      )}

      {tab === "teams" && (
        <section className="panel">
          <h2>Production Houses</h2>

          {dbPlayers.length === 0 ? (
            <div className="muted">Join a room to see its players.</div>
          ) : (
            <>
              <div className="grid">
                {dbPlayers.map((player, index) => {
                  const color = playerColor(index);
                  const portfolio = portfoliosByPlayer[player.id] || [];
                  const totalSpent = portfolio.reduce(
                    (sum, item) => sum + item.price,
                    0
                  );

                  return (
                    <div
                      className="player"
                      key={player.id}
                      style={{
                        borderTop: `3px solid ${color}`,
                        marginBottom: 12,
                      }}
                    >
                      <div style={{ color, fontWeight: 900 }}>
                        #{index + 1} {player.house_name}
                      </div>

                      <div style={{ color, fontWeight: 800 }}>
                        {player.display_name}
                        {player.user_id === dbHostId ? " · HOST" : ""}
                        {player.user_id === authUserId ? " · YOU" : ""}
                      </div>

                      <div
                        className="grid"
                        style={{
                          gridTemplateColumns: "repeat(2,minmax(0,1fr))",
                          marginTop: 12,
                        }}
                      >
                        <div>
                          <div className="muted">BALANCE</div>
                          <div className="stat gold">
                            ₹{Number(player.budget).toFixed(1)} Cr
                          </div>
                        </div>

                        <div>
                          <div className="muted">MOVIES</div>
                          <div className="stat">
                            {portfolio.length}/15
                          </div>
                        </div>
                      </div>

                      <div className="muted" style={{ marginTop: 8 }}>
                        Total spent: ₹{totalSpent.toFixed(1)} Cr
                      </div>

                      <div
                        style={{
                          marginTop: 14,
                          paddingTop: 10,
                          borderTop: "1px solid #293449",
                        }}
                      >
                        <div style={{ fontWeight: 800, marginBottom: 8 }}>
                          Movie Collection
                        </div>

                        {portfolio.length === 0 ? (
                          <div className="muted">
                            No movies acquired yet.
                          </div>
                        ) : (
                          portfolio.map((item, movieIndex) => (
                            <div
                              key={`${item.title}-${movieIndex}`}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                gap: 10,
                                padding: "7px 0",
                                borderBottom: "1px solid #293449",
                              }}
                            >
                              <span>{item.title}</span>
                              <b style={{ whiteSpace: "nowrap" }}>
                                ₹{item.price.toFixed(1)} Cr
                              </b>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <h3>Leaderboard · Remaining Budget</h3>

              {leaderboard.map((player, index) => {
                const originalIndex = dbPlayers.findIndex(
                  (p) => p.id === player.id
                );

                return (
                  <div
                    key={player.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: 8,
                      borderBottom: "1px solid #293449",
                    }}
                  >
                    <span
                      style={{
                        color: playerColor(originalIndex),
                        fontWeight: 800,
                      }}
                    >
                      {index + 1}. {player.house_name}
                    </span>

                    <b>₹{Number(player.budget).toFixed(1)} Cr</b>
                  </div>
                );
              })}
            </>
          )}
        </section>
      )}

      {tab === "rules" && (
        <section className="panel">
          <h2>Auction rules</h2>

          <ul style={{ lineHeight: 2, color: "#cbd5e1" }}>
            <li>Up to 10 production houses, each starts with ₹150 crore.</li>
            <li>The host can start with fewer than 10 players.</li>
            <li>Each house can acquire up to 15 movies.</li>
            <li>The first bid starts at the movie's base price.</li>
            <li>Bid increments are ₹0.5 crore.</li>
            <li>The timer resets after every valid bid.</li>
            <li>Movies are automatically sold or marked unsold when time expires.</li>
            <li>A sold or unsold result is displayed for five seconds.</li>
            <li>The next movie starts automatically after the result.</li>
            <li>Unsold movies can return in a second round.</li>
            <li>Game ratings are subjective scoring values.</li>
          </ul>
        </section>
      )}

      <section className="panel" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Room status</h3>
        <div className="muted">
          {joined
            ? `Connected to room ${dbRoomCode}. ${dbPlayers.length} player(s). Status: ${roomStatus}.`
            : "Create a room or enter a friend's room code to begin."}
        </div>
      </section>

      <footer
        className="muted"
        style={{
          fontSize: 12,
          marginTop: 24,
          textAlign: "center",
        }}
      >
        KOLLYWOOD AUCTION 2026 · Multiplayer Auction
      </footer>
    </main>
  );
}
