
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { playGameAudio } from "@/lib/gameAudio";
import { jsPDF } from "jspdf";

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

type UpcomingMovie = {
  id: string;
  movie_id: string;
  title: string;
  year: number;
  genre: string;
  category: string;
  base_price: number;
  auction_order: number;
};

type PortfolioItem = {
  title: string;
  price: number;
};

type Tab = "auction" | "upcoming" | "squad" | "players" | "more";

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
  const [tab, setTab] = useState<Tab>("auction");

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
  const [upcomingMovies, setUpcomingMovies] = useState<UpcomingMovie[]>([]);

  const [timerInput, setTimerInput] = useState("20");
  const [currentTime, setCurrentTime] = useState(Date.now());

  const [roomLoading, setRoomLoading] = useState(false);
  const [endingAuction, setEndingAuction] = useState(false);
  const [startingAuction, setStartingAuction] = useState(false);
  const [bidding, setBidding] = useState(false);
  const [changingTimer, setChangingTimer] = useState(false);
  const [removingPlayerId, setRemovingPlayerId] = useState<string | null>(null);

  const [joined, setJoined] = useState(false);
  const [notice, setNotice] = useState(
    "Sign in and create a room or join your friends."
  );

  const settlementKeyRef = useRef("");
  const advanceKeyRef = useRef("");
  const introStartKeyRef = useRef("");
  const resultSoundKeyRef = useRef("");
  const countdownSoundKeyRef = useRef("");
  const refreshVersionRef = useRef(0);
  const currentRoomMovieIdRef = useRef<string | null>(null);

  const isHost = Boolean(
    joined && authUserId && dbHostId && authUserId === dbHostId
  );

  const myPlayer = dbPlayers.find(
    (player) => player.user_id === authUserId
  );

  const myPortfolio = myPlayer
    ? portfoliosByPlayer[myPlayer.id] || []
    : [];

  function downloadMovieListPDF() {
    const doc = new jsPDF();

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const gold = [212, 175, 55];
    const black = [12, 12, 12];
    const white = [245, 245, 245];

    const productionHouse = myPlayer?.house_name || houseName;
    const producerName = myPlayer?.display_name || myName;

    const movies = myPortfolio;
    const totalSpent = movies.reduce(
      (sum, movie) => sum + Number(movie.price || 0),
      0
    );
    const remainingBudget = Number(myPlayer?.budget ?? 250);

    doc.setFillColor(black[0], black[1], black[2]);
    doc.rect(0, 0, pageWidth, pageHeight, "F");

    doc.setTextColor(gold[0], gold[1], gold[2]);
    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.text("KOLLYWOOD AUCTION 2026", pageWidth / 2, 22, {
      align: "center",
    });

    doc.setFontSize(15);
    doc.text("PRODUCTION HOUSE REPORT", pageWidth / 2, 33, {
      align: "center",
    });

    doc.setDrawColor(gold[0], gold[1], gold[2]);
    doc.line(15, 40, pageWidth - 15, 40);

    doc.setTextColor(white[0], white[1], white[2]);
    doc.setFontSize(11);
    doc.text(`Production House: ${productionHouse}`, 15, 52);
    doc.text(`Producer: ${producerName}`, 15, 61);
    doc.text(`Date: ${new Date().toLocaleDateString("en-IN")}`, 15, 70);

    let y = 87;

    doc.setTextColor(gold[0], gold[1], gold[2]);
    doc.setFont("helvetica", "bold");
    doc.text("NO.", 15, y);
    doc.text("MOVIE TITLE", 30, y);
    doc.text("PRICE", pageWidth - 15, y, { align: "right" });

    doc.line(15, y + 3, pageWidth - 15, y + 3);
    y += 13;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);

    if (movies.length === 0) {
      doc.setTextColor(white[0], white[1], white[2]);
      doc.text("No movies acquired yet.", 15, y);
    } else {
      movies.forEach((movie, index) => {
        const titleLines = doc.splitTextToSize(movie.title, 115);
        const rowHeight = Math.max(8, titleLines.length * 5);

        if (y + rowHeight > pageHeight - 55) {
          doc.addPage();
          doc.setFillColor(black[0], black[1], black[2]);
          doc.rect(0, 0, pageWidth, pageHeight, "F");
          y = 20;
        }

        doc.setTextColor(white[0], white[1], white[2]);
        doc.text(String(index + 1), 15, y);
        doc.text(titleLines, 30, y);
        doc.text(
          `Rs. ${Number(movie.price).toFixed(2)}`,
          pageWidth - 15,
          y,
          { align: "right" }
        );

        y += rowHeight + 5;
      });
    }

    if (y + 40 > pageHeight - 15) {
      doc.addPage();
      doc.setFillColor(black[0], black[1], black[2]);
      doc.rect(0, 0, pageWidth, pageHeight, "F");
      y = 25;
    }

    y += 8;
    doc.setDrawColor(gold[0], gold[1], gold[2]);
    doc.line(15, y, pageWidth - 15, y);
    y += 12;

    doc.setFont("helvetica", "bold");
    doc.setTextColor(gold[0], gold[1], gold[2]);
    doc.text(`Total Movies: ${movies.length}`, 15, y);
    y += 9;
    doc.text(`Total Spent: Rs. ${totalSpent.toFixed(2)}`, 15, y);
    y += 9;
    doc.text(
      `Remaining Budget: Rs. ${remainingBudget.toFixed(2)}`,
      15,
      y
    );

    doc.save(`${productionHouse.replace(/[^a-z0-9]/gi, "_")}_Movie_List.pdf`);
  }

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

  const remainingSeconds = auctionState?.ends_at
    ? Math.max(
        0,
        Math.ceil(
          (new Date(auctionState.ends_at).getTime() - currentTime) / 1000
        )
      )
    : 0;

  const resultSeconds = auctionState?.result_until
    ? Math.max(
        0,
        Math.ceil(
          (new Date(auctionState.result_until).getTime() - currentTime) / 1000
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
    setUpcomingMovies([]);
    setRoomStatus("lobby");
    setRoom("");
    setTab("auction");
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

      // Ignore older async refreshes if a newer auction-state update arrives.
      const refreshVersion = ++refreshVersionRef.current;

      const [playersResult, roomResult, auctionResult, upcomingResult] =
        await Promise.all([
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

          client
            .from("room_movies")
            .select(
              "id, movie_id, category, base_price, auction_order, status"
            )
            .eq("room_id", roomId)
            .eq("status", "available")
            .order("auction_order", { ascending: true }),
        ]);

      if (playersResult.error) throw playersResult.error;
      if (roomResult.error) throw roomResult.error;
      if (auctionResult.error) throw auctionResult.error;
      if (upcomingResult.error) throw upcomingResult.error;

      const players = (playersResult.data || []) as DatabasePlayer[];

      setDbPlayers(players);
      setRoomStatus(roomResult.data.status);

      const ownPlayer = players.find(
        (player) => player.user_id === userId
      );

      setDbMyPlayerId(ownPlayer?.id || null);

      const state = auctionResult.data as AuctionState | null;

      let nextMovie: ActiveMovie | null = null;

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

        nextMovie = {
          id: lot.id,
          movie_id: lot.movie_id,
          title: movie.title,
          year: movie.year,
          genre: movie.genre,
          game_rating: movie.game_rating,
          category: lot.category,
          base_price: Number(lot.base_price),
          status: lot.status,
        };
      }

      // A slower request for the previous lot must never restore its poster.
      if (refreshVersion !== refreshVersionRef.current) return;

      const refreshedMovieId = state?.current_room_movie_id ?? null;
      if (
        currentRoomMovieIdRef.current !== null &&
        refreshedMovieId !== currentRoomMovieIdRef.current
      ) {
        return;
      }

      currentRoomMovieIdRef.current = refreshedMovieId;
      setActiveMovie(nextMovie);
      setAuctionState(state);

      // Load titles for every movie currently available in the auction queue.
      const availableLots = upcomingResult.data || [];
      const upcomingMovieIds = Array.from(
        new Set(availableLots.map((lot) => lot.movie_id))
      );

      let upcomingMovieRows: {
        id: string;
        title: string;
        year: number;
        genre: string;
      }[] = [];

      if (upcomingMovieIds.length > 0) {
        const { data, error } = await client
          .from("movies")
          .select("id, title, year, genre")
          .in("id", upcomingMovieIds);

        if (error) throw error;
        upcomingMovieRows = data || [];
      }

      const nextUpcomingMovies: UpcomingMovie[] = availableLots
        .map((lot) => {
          const movie = upcomingMovieRows.find(
            (entry) => entry.id === lot.movie_id
          );

          if (!movie) return null;

          return {
            id: lot.id,
            movie_id: lot.movie_id,
            title: movie.title,
            year: movie.year,
            genre: movie.genre,
            category: lot.category,
            base_price: Number(lot.base_price),
            auction_order: Number(lot.auction_order),
          };
        })
        .filter((movie): movie is UpcomingMovie => movie !== null)
        .sort((a, b) => a.auction_order - b.auction_order);

      setUpcomingMovies(nextUpcomingMovies);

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
      setTab("auction");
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
      setTab("auction");
      setNotice("");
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
        (payload) => {
          if (!active) return;

          // Bid updates only change auction_state. Apply the new row directly
          // instead of reloading players, movies, queue and portfolios.
          if (payload.eventType === "DELETE") {
            setAuctionState(null);
            return;
          }

          if (payload.new) {
            const nextState = payload.new as AuctionState;
            const nextMovieId = nextState.current_room_movie_id ?? null;
            const previousMovieId = currentRoomMovieIdRef.current;

            // On a new lot, invalidate any in-flight fetch for the old lot
            // before it has a chance to put the previous poster back on screen.
            if (previousMovieId !== nextMovieId) {
              currentRoomMovieIdRef.current = nextMovieId;
              refreshVersionRef.current += 1;
              setActiveMovie(null);
              void refreshAuctionData(roomId, userId);
            }

            setAuctionState(nextState);
          }
        }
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

  // Play the SOLD or UNSOLD sound once for each auction result.
  useEffect(() => {
    if (
      roomStatus !== "live" ||
      auctionState?.phase !== "result" ||
      !auctionState.result_until ||
      !auctionState.result_status
    ) {
      return;
    }

    const resultKey =
      auctionState.current_room_movie_id +
      ":" +
      auctionState.result_until;

    if (resultSoundKeyRef.current === resultKey) return;

    resultSoundKeyRef.current = resultKey;

    const soundFile =
      auctionState.result_status === "sold"
        ? "/sold.wav"
        : auctionState.result_status === "unsold"
          ? "/unsold.wav"
          : null;

    if (soundFile) {
      playGameAudio(soundFile, 0.85);
    }
  }, [
    roomStatus,
    auctionState?.phase,
    auctionState?.result_status,
    auctionState?.result_until,
    auctionState?.current_room_movie_id,
  ]);

  // Play the countdown sound once during the final five seconds.
  useEffect(() => {
    if (
      !joined ||
      roomStatus !== "live" ||
      auctionState?.phase !== "bidding" ||
      !auctionState.current_room_movie_id ||
      !auctionState.ends_at ||
      remainingSeconds <= 0 ||
      remainingSeconds > 5
    ) {
      return;
    }

    const countdownKey =
      auctionState.current_room_movie_id + ":" + auctionState.ends_at;

    if (countdownSoundKeyRef.current === countdownKey) return;

    countdownSoundKeyRef.current = countdownKey;

    playGameAudio("/countdown.wav", 0.85);
  }, [
    joined,
    roomStatus,
    auctionState?.phase,
    auctionState?.current_room_movie_id,
    auctionState?.ends_at,
    remainingSeconds,
  ]);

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

  // Automatically start bidding after the four-second movie reveal.
  useEffect(() => {
    const client = supabase;

    if (
      !client ||
      !joined ||
      roomStatus !== "live" ||
      auctionState?.phase !== "intro" ||
      !auctionState.result_until
    ) {
      return;
    }

    const key =
      auctionState.current_room_movie_id + ":" + auctionState.result_until;

    if (currentTime < new Date(auctionState.result_until).getTime()) return;
    if (introStartKeyRef.current === key) return;

    introStartKeyRef.current = key;

    void client
      .rpc("start_current_lot_bidding", { p_room_code: dbRoomCode })
      .then(async ({ error }) => {
        if (error) {
          console.error("Start bidding:", error.message);
          introStartKeyRef.current = "";
          return;
        }

        if (dbRoomId && authUserId) {
          await refreshAuctionData(dbRoomId, authUserId);
        }
      }, (error) => {
        console.error("Start bidding request:", getErrorMessage(error));
        introStartKeyRef.current = "";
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

      setNotice("");
    } catch (error) {
      setNotice("Could not start auction: " + getErrorMessage(error));
    } finally {
      setStartingAuction(false);
    }
  }

  async function handlePlaceBid() {
    if (
      !supabase ||
      !joined ||
      !activeMovie ||
      auctionState?.phase !== "bidding"
    ) {
      return;
    }

    setBidding(true);
    setNotice("");

    try {
      const { error } = await supabase.rpc("place_bid", {
        p_room_code: dbRoomCode,
      });

      if (error) throw error;

      // The auction_state realtime event updates the bid for every player.
      // Do not wait for a full room refresh after a successful bid.
      setNotice("");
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

  async function handleRemovePlayer(player: DatabasePlayer) {
    if (
      !supabase ||
      !isHost ||
      roomStatus !== "lobby" ||
      player.user_id === dbHostId ||
      !dbRoomCode
    ) {
      return;
    }

    const confirmed = window.confirm(
      `Remove ${player.house_name} (${player.display_name}) from this room?\n\n` +
        "They can rejoin using the same room code, but they will start fresh with ₹250 Cr and an empty squad."
    );

    if (!confirmed) return;

    setRemovingPlayerId(player.id);
    setNotice("Removing player...");

    try {
      const { error } = await supabase.rpc("remove_room_player", {
        p_room_code: dbRoomCode,
        p_player_id: player.id,
      });

      if (error) throw error;

      if (dbRoomId && authUserId) {
        await refreshAuctionData(dbRoomId, authUserId);
      }

      setNotice(`${player.house_name} was removed from the room.`);
    } catch (error) {
      setNotice("Could not remove player: " + getErrorMessage(error));
    } finally {
      setRemovingPlayerId(null);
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

  const navigation: { id: Tab; label: string; icon: string }[] = [
    { id: "auction", label: "Auction", icon: "🎬" },
    { id: "upcoming", label: "Upcoming", icon: "📋" },
    { id: "squad", label: "Squad", icon: "🏆" },
    { id: "players", label: "Players", icon: "👥" },
    { id: "more", label: "More", icon: "☰" },
  ];

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <div className="app-brand-mark">KA</div>
          <div className="app-brand-text">
            <div className="app-eyebrow">THE BATTLE OF PRODUCERS</div>
            <div className="app-title">
              KOLLYWOOD <span>AUCTION</span>
            </div>
          </div>
        </div>

        <div className="app-room-chip">
          <span className="app-room-label">ROOM</span>
          <strong>{dbRoomCode || "------"}</strong>
        </div>
      </header>

      {!joined ? (
        <div className="app-content join-content">
          <section className="welcome-section">
            <div className="welcome-kicker">WELCOME, PRODUCER</div>
            <h1>
              Build your
              <br />
              <span>cinema empire.</span>
            </h1>
            <p>
              Create your production house, compete with friends and build
              your dream Tamil movie collection.
            </p>
          </section>

          <section className="app-card join-card">
            <div className="section-heading">
              <span className="section-icon">✦</span>
              <div>
                <h2>Enter the auction</h2>
                <p>Create a new room or join your friends.</p>
              </div>
            </div>

            <label className="app-field">
              <span>Producer name</span>
              <input
                className="input"
                value={myName}
                onChange={(e) => setMyName(e.target.value)}
                placeholder="Your name"
                maxLength={30}
              />
            </label>

            <label className="app-field">
              <span>Production house</span>
              <input
                className="input"
                value={houseName}
                onChange={(e) => setHouseName(e.target.value)}
                placeholder="Your studio name"
                maxLength={40}
              />
            </label>

            <button
              className="btn app-primary-button"
              onClick={createDatabaseRoom}
              disabled={roomLoading}
            >
              {roomLoading ? "Creating room..." : "CREATE A ROOM"}
            </button>

            <div className="join-divider">
              <span>OR JOIN YOUR FRIENDS</span>
            </div>

            <label className="app-field">
              <span>Room code</span>
              <input
                className="input room-code-input"
                value={room}
                onChange={(e) => setRoom(e.target.value.toUpperCase())}
                placeholder="ENTER CODE"
                maxLength={6}
              />
            </label>

            <button
              className="btn2 app-secondary-button"
              onClick={joinDatabaseRoom}
              disabled={roomLoading}
            >
              {roomLoading ? "Joining room..." : "JOIN ROOM"}
            </button>
          </section>

          <div className="join-footer">
            <span>UP TO 20 PRODUCTION HOUSES</span>
            <span>₹250 CR STARTING BUDGET</span>
          </div>

          {notice && <div className="notice app-notice">{notice}</div>}
        </div>
      ) : (
        <>
          <div className="app-session-strip">
            <div className="session-status">
              <span
                className={`status-dot ${
                  roomStatus === "live" ? "is-live" : ""
                }`}
              />
              {roomStatus === "live"
                ? "LIVE AUCTION"
                : roomStatus === "finished"
                  ? "AUCTION FINISHED"
                  : "WAITING ROOM"}
            </div>

            <div className="session-player-count">
              {dbPlayers.length}/20 PLAYERS
            </div>
          </div>

          <div className="app-content">
            {tab === "auction" && (
              <section className="screen screen-auction">
                {roomStatus === "lobby" && (
                  <div className="app-card lobby-card">
                    <div className="lobby-emblem">🎬</div>
                    <div className="welcome-kicker">THE AUCTION FLOOR</div>
                    <h2>Ready for the big show?</h2>
                    <p>
                      The host can start the auction whenever everyone is
                      ready. You do not need to wait for all 20 players.
                    </p>

                    <div className="lobby-stats">
                      <div>
                        <strong>{dbPlayers.length}/20</strong>
                        <span>PRODUCERS</span>
                      </div>
                      <div>
                        <strong>₹250 Cr</strong>
                        <span>STARTING BUDGET</span>
                      </div>
                    </div>

                    {isHost ? (
                      <div className="host-start-controls">
                        <label className="app-field">
                          <span>Bidding timer (5–300 seconds)</span>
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
                          className="btn app-primary-button"
                          onClick={handleStartAuction}
                          disabled={startingAuction}
                        >
                          {startingAuction ? "STARTING..." : "START AUCTION"}
                        </button>
                      </div>
                    ) : (
                      <div className="waiting-host">
                        Waiting for the host to start the auction...
                      </div>
                    )}
                  </div>
                )}

                {roomStatus === "live" && activeMovie && auctionState && (
                  <>
                    <div className="auction-topline">
                      <span className="live-indicator">
                        <span className="status-dot is-live" />
                        {auctionState.phase === "result"
                          ? "RESULT ANNOUNCEMENT"
                          : auctionState.phase === "intro"
                            ? "NEXT MOVIE REVEAL"
                            : "BIDDING LIVE"}
                      </span>
                      <span className="round-label">
                        ROUND {auctionState.round || 1}
                      </span>
                    </div>

                    <div
                      className={`movie-poster app-movie-poster ${
                        auctionState.phase === "intro" ? "intro-poster" : ""
                      }`}
                      style={{
                        position: "relative",
                        overflow: "hidden",
                        background: "#080808",
                      }}
                    >
                      <img
                        key={activeMovie.movie_id}
                        src={`/posters/${activeMovie.movie_id}.jpg`}
                        alt={`${activeMovie.title} movie poster`}
                        onError={(event) => {
                          const image = event.currentTarget;

                          if (image.src.endsWith(".jpg")) {
                            image.src = `/posters/${activeMovie.movie_id}.webp`;
                          } else {
                            image.style.display = "none";
                          }
                        }}
                        style={{
                          position: "absolute",
                          inset: 0,
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                          zIndex: 2,
                        }}
                      />
                    </div>

                    <div
                      className={`movie-details-row ${
                        auctionState.phase === "intro" ? "intro-details" : ""
                      }`}
                    >
                      <div>
                        <h2 className="auction-movie-title">
                          {activeMovie.title}
                        </h2>
                      </div>
                      <span className="pill">{activeMovie.year}</span>
                    </div>

                    {auctionState.phase === "result" ? (
                      <div
                        className={`result-card ${
                          auctionState.result_status === "sold"
                            ? "result-sold"
                            : "result-unsold"
                        }`}
                      >
                        {auctionState.result_status === "sold" ? (
                          <>
                            <div className="result-kicker">🎉 HAMMER FALLS</div>
                            <h2>MOVIE SOLD!</h2>
                            <div className="result-divider" />
                            <span className="result-small-label">SOLD TO</span>
                            <strong className="result-house">
                              {resultPlayer?.house_name ||
                                "Winning Production House"}
                            </strong>
                            <span className="result-producer">
                              {resultPlayer?.display_name || "Winning producer"}
                            </span>
                            <div className="result-price">
                              ₹
                              {Number(
                                auctionState.result_price || 0
                              ).toFixed(1)}{" "}
                              Cr
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="result-kicker">AUCTION RESULT</div>
                            <h2>MOVIE UNSOLD</h2>
                            <div className="result-divider" />
                            <p>No valid bids were received for this movie.</p>
                          </>
                        )}

                        <div className="result-countdown">
                          <span>NEXT MOVIE STARTING IN</span>
                          <strong>{resultSeconds}s</strong>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="bid-metrics">
                          <div
                            className={`metric-card ${
                              auctionState.phase === "intro"
                                ? "intro-base-price"
                                : ""
                            }`}
                          >
                            <span>BASE PRICE</span>
                            <strong>
                              ₹{activeMovie.base_price.toFixed(1)} Cr
                            </strong>
                          </div>

                          <div
                            className={`metric-card metric-highlight ${
                              auctionState.phase === "intro"
                                ? "intro-current-bid"
                                : ""
                            }`}
                          >
                            <span>CURRENT BID</span>
                            <strong>₹{displayBid.toFixed(1)} Cr</strong>
                          </div>
                        </div>

                        <div
                          className={`timer-card ${
                            auctionState.phase === "intro" ? "intro-timer" : ""
                          }`}
                        >
                          <span className="timer-label">
                            {auctionState.phase === "intro"
                              ? "GET READY"
                              : "TIME REMAINING"}
                          </span>

                          <strong
                            className={`timer-value ${
                              auctionState.phase === "intro"
                                ? ""
                                : remainingSeconds > 0 && remainingSeconds <= 5
                                  ? "timer-urgent"
                                  : ""
                            }`}
                          >
                            {auctionState.phase === "intro"
                              ? resultSeconds
                              : remainingSeconds}
                            <small>s</small>
                          </strong>

                          <span className="timer-caption">
                            {auctionState.phase === "intro"
                              ? "Bidding opens shortly..."
                              : remainingSeconds === 0
                                ? "Settling this movie..."
                                : "Bidding is open"}
                          </span>
                        </div>

                        <div
                          className={`highest-bidder ${
                            auctionState.phase === "intro"
                              ? "intro-bidder"
                              : ""
                          }`}
                        >
                          <span className="highest-bidder-icon">♛</span>
                          <div>
                            <span>HIGHEST BIDDER</span>
                            <strong
                              style={{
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
                            </strong>
                          </div>
                        </div>

                        <button
                          className={`btn app-bid-button ${
                            auctionState.phase === "intro"
                              ? "intro-bid-button"
                              : ""
                          }`}
                          onClick={handlePlaceBid}
                          disabled={
                            auctionState.phase !== "bidding" ||
                            bidding ||
                            remainingSeconds <= 0 ||
                            !myPlayer ||
                            myPortfolio.length >= 25 ||
                            !activeMovie
                          }
                        >
                          {auctionState.phase === "intro"
                            ? "GET READY"
                            : bidding
                              ? "PLACING BID..."
                              : `BID ₹${displayBid.toFixed(1)} Cr`}
                        </button>

                        <div
                          className={`bid-hint ${
                            auctionState.phase === "intro" ? "intro-hint" : ""
                          }`}
                        >
                          {auctionState.phase === "intro"
                            ? "The auction will open automatically."
                            : auctionState.current_bid > 0
                              ? "Next bid increases by ₹0.5 Cr."
                              : "Your first bid starts at the movie's base price."}
                        </div>
                      </>
                    )}
                  </>
                )}

                {roomStatus === "live" && !activeMovie && (
                  <div className="app-card empty-state">
                    <div className="loading-symbol">✦</div>
                    <h2>Loading current movie...</h2>
                    <p>Please wait while the auction updates.</p>
                  </div>
                )}

                {roomStatus === "finished" && (
                  <div className="app-card empty-state">
                    <div className="lobby-emblem">🏆</div>
                    <h2>Auction completed!</h2>
                    <p>
                      There are no more available movies in this auction.
                    </p>
                    <button
                      className="btn2 app-secondary-button"
                      onClick={() => setTab("players")}
                    >
                      VIEW FINAL LEADERBOARD
                    </button>
                  </div>
                )}
              </section>
            )}

            {tab === "upcoming" && (
              <section className="screen screen-upcoming">
                <div className="screen-heading">
                  <div className="welcome-kicker">THE MOVIE QUEUE</div>
                  <h1>Upcoming Movies</h1>
                  <p>
                    Every movie waiting to enter the auction, in the actual
                    auction order.
                  </p>
                </div>

                <div
                  className="app-card"
                  style={{
                    padding: "16px",
                    marginBottom: "14px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          color: "#d4af37",
                          fontSize: "11px",
                          fontWeight: 700,
                          letterSpacing: "1.5px",
                        }}
                      >
                        MOVIES IN QUEUE
                      </div>
                      <div
                        style={{
                          fontSize: "28px",
                          fontWeight: 800,
                          marginTop: "4px",
                        }}
                      >
                        {upcomingMovies.length}
                      </div>
                    </div>

                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          color: "#999",
                          fontSize: "10px",
                          letterSpacing: "1px",
                        }}
                      >
                        CURRENT ROUND
                      </div>
                      <div
                        style={{
                          color: "#d4af37",
                          fontSize: "20px",
                          fontWeight: 800,
                          marginTop: "4px",
                        }}
                      >
                        {auctionState?.round || 1}
                      </div>
                    </div>
                  </div>
                </div>

                {upcomingMovies.length === 0 ? (
                  <div className="app-card empty-state">
                    <div className="lobby-emblem">
                      {roomStatus === "finished" ? "🏆" : "🎞️"}
                    </div>
                    <h2>
                      {roomStatus === "finished"
                        ? "Auction completed"
                        : roomStatus === "lobby"
                          ? "Waiting for auction"
                          : "No upcoming movies"}
                    </h2>
                    <p>
                      {roomStatus === "finished"
                        ? "All movies in this auction have been completed."
                        : roomStatus === "lobby"
                          ? "The movie queue will appear here when the auction begins."
                          : "There are currently no movies marked as available."}
                    </p>
                    <button
                      className="btn2 app-secondary-button"
                      onClick={() => setTab("auction")}
                    >
                      BACK TO AUCTION
                    </button>
                  </div>
                ) : (
                  <div
  className="app-card"
  style={{
    padding: "8px 14px",
    marginBottom: "20px",
    maxHeight: "calc(100dvh - 300px)",
    overflowY: "auto",
  }}
>
                    {upcomingMovies.map((movie, index) => (
                      <div
                        key={movie.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                          padding: "13px 2px",
                          borderBottom:
                            index === upcomingMovies.length - 1
                              ? "none"
                              : "1px solid rgba(255,255,255,0.09)",
                        }}
                      >
                        <div
                          style={{
                            width: "34px",
                            height: "34px",
                            flexShrink: 0,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: "9px",
                            background: "rgba(212,175,55,0.12)",
                            border: "1px solid rgba(212,175,55,0.3)",
                            color: "#d4af37",
                            fontSize: "12px",
                            fontWeight: 800,
                          }}
                        >
                          {String(index + 1).padStart(2, "0")}
                        </div>

                        <div
                          style={{
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <div
                            style={{
                              fontSize: "14px",
                              fontWeight: 700,
                              color: "#f4f4f4",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {movie.title}
                          </div>

                          <div
                            style={{
                              color: "#999",
                              fontSize: "11px",
                              marginTop: "4px",
                            }}
                          >
                            {movie.year}
                            {movie.genre ? ` · ${movie.genre}` : ""}
                          </div>
                        </div>

                        <div
                          style={{
                            flexShrink: 0,
                            textAlign: "right",
                          }}
                        >
                          <div
                            style={{
                              color: "#d4af37",
                              fontSize: "12px",
                              fontWeight: 800,
                            }}
                          >
                            ₹{movie.base_price.toFixed(1)} Cr
                          </div>
                          <div
                            style={{
                              color: "#888",
                              fontSize: "9px",
                              marginTop: "4px",
                              letterSpacing: "0.6px",
                            }}
                          >
                            BASE PRICE
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  style={{
                    color: "#888",
                    fontSize: "10px",
                    textAlign: "center",
                    letterSpacing: "0.8px",
                    padding: "4px 0 14px",
                  }}
                >
                  LIVE QUEUE · AUTOMATICALLY UPDATED FOR ALL PLAYERS
                </div>
              </section>
            )}

            {tab === "squad" && (
              <section className="screen">
                <div className="screen-heading">
                  <div className="welcome-kicker">YOUR CINEMA EMPIRE</div>
                  <h1>My Squad</h1>
                  <p>Your production house and acquired movie collection.</p>
                </div>

                <div className="app-card squad-profile">
                  <div className="squad-avatar">🏆</div>
                  <div className="squad-name">
                    <span>PRODUCTION HOUSE</span>
                    <h2>{myPlayer?.house_name || houseName}</h2>
                    <p>
                      {myPlayer?.display_name || myName}
                      {isHost ? " · HOST" : ""}
                    </p>
                  </div>
                </div>

                <div className="squad-stats">
                  <div className="metric-card">
                    <span>REMAINING BALANCE</span>
                    <strong className="gold">
                      ₹{Number(myPlayer?.budget ?? 250).toFixed(1)} Cr
                    </strong>
                  </div>
                  <div className="metric-card">
                    <span>MOVIES ACQUIRED</span>
                    <strong>{myPortfolio.length}/25</strong>
                  </div>
                </div>

                <div className="app-card collection-card">
                  <div className="collection-heading">
                    <h2>My Collection</h2>
                    <span>{myPortfolio.length} MOVIES</span>
                  </div>

                  {myPortfolio.length === 0 ? (
                    <div className="empty-collection">
                      <span>🎞️</span>
                      <strong>Your collection is empty</strong>
                      <p>Win movies in the live auction to build your squad.</p>
                      <button
                        className="btn2"
                        onClick={() => setTab("auction")}
                      >
                        GO TO AUCTION
                      </button>
                    </div>
                  ) : (
                    <div className="collection-list">
                      {myPortfolio.map((item, index) => (
                        <div
                          className="collection-item"
                          key={`${item.title}-${index}`}
                        >
                          <div className="collection-number">
                            {String(index + 1).padStart(2, "0")}
                          </div>
                          <div className="collection-movie">
                            <strong>{item.title}</strong>
                            <span>ACQUIRED MOVIE</span>
                          </div>
                          <b>₹{item.price.toFixed(1)} Cr</b>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  className="btn app-primary-button"
                  onClick={downloadMovieListPDF}
                  type="button"
                >
                  DOWNLOAD MOVIE LIST (PDF)
                </button>
              </section>
            )}

            {tab === "players" && (
              <section className="screen">
                <div className="screen-heading">
                  <div className="welcome-kicker">THE COMPETITION</div>
                  <h1>Production Houses</h1>
                  <p>
                    See every producer, their remaining budget and movie
                    collection.
                  </p>
                </div>

                <div className="players-summary">
                  <div>
                    <strong>{dbPlayers.length}</strong>
                    <span>PLAYERS</span>
                  </div>
                  <div>
                    <strong>20</strong>
                    <span>MAXIMUM</span>
                  </div>
                  <div>
                    <strong>
                      {dbPlayers.reduce(
                        (sum, player) =>
                          sum + (portfoliosByPlayer[player.id] || []).length,
                        0
                      )}
                    </strong>
                    <span>MOVIES SOLD</span>
                  </div>
                </div>

                <div className="leaderboard-card app-card">
                  <div className="collection-heading">
                    <h2>Budget Leaderboard</h2>
                    <span>REMAINING BUDGET</span>
                  </div>

                  {leaderboard.length === 0 ? (
                    <p className="muted">No players have joined yet.</p>
                  ) : (
                    leaderboard.map((player, index) => {
                      const originalIndex = dbPlayers.findIndex(
                        (p) => p.id === player.id
                      );

                      return (
                        <div className="leaderboard-row" key={player.id}>
                          <div className="leaderboard-rank">
                            {index === 0
                              ? "👑"
                              : String(index + 1).padStart(2, "0")}
                          </div>
                          <div
                            className="leaderboard-avatar"
                            style={{
                              borderColor: playerColor(originalIndex),
                              color: playerColor(originalIndex),
                            }}
                          >
                            {player.house_name.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="leaderboard-player">
                            <strong>{player.house_name}</strong>
                            <span>
                              {player.display_name}
                              {player.user_id === authUserId ? " · YOU" : ""}
                              {player.user_id === dbHostId ? " · HOST" : ""}
                            </span>
                          </div>
                          <div className="leaderboard-budget">
                            ₹{Number(player.budget).toFixed(1)}
                            <small>Cr</small>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="screen-subheading">
                  <h2>All Production Houses</h2>
                  <span>{dbPlayers.length} REGISTERED</span>
                </div>

                {dbPlayers.map((player, index) => {
                  const color = playerColor(index);
                  const portfolio = portfoliosByPlayer[player.id] || [];
                  const totalSpent = portfolio.reduce(
                    (sum, item) => sum + item.price,
                    0
                  );

                  return (
                    <div className="app-card player-detail-card" key={player.id}>
                      <div className="player-detail-top">
                        <div
                          className="player-detail-avatar"
                          style={{ background: color }}
                        >
                          {player.house_name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="player-detail-name">
                          <strong>{player.house_name}</strong>
                          <span>
                            {player.display_name}
                            {player.user_id === dbHostId ? " · HOST" : ""}
                            {player.user_id === authUserId ? " · YOU" : ""}
                          </span>
                        </div>
                        <div className="player-detail-balance">
                          ₹{Number(player.budget).toFixed(1)} Cr
                        </div>
                      </div>

                      <div className="player-detail-stats">
                        <span>{portfolio.length}/25 movies</span>
                        <span>Spent ₹{totalSpent.toFixed(1)} Cr</span>
                      </div>

                      {isHost &&
                        roomStatus === "lobby" &&
                        player.user_id !== dbHostId && (
                          <button
                            className="btn2 app-secondary-button"
                            onClick={() => void handleRemovePlayer(player)}
                            disabled={removingPlayerId !== null}
                            style={{
                              width: "100%",
                              marginTop: "12px",
                              borderColor: "rgba(239,68,68,0.65)",
                              color: "#ff7777",
                              opacity: removingPlayerId !== null ? 0.65 : 1,
                            }}
                          >
                            {removingPlayerId === player.id
                              ? "REMOVING PLAYER..."
                              : "REMOVE PLAYER"}
                          </button>
                        )}

                      {portfolio.length > 0 && (
                        <div className="player-movie-list">
                          {portfolio.map((item, movieIndex) => (
                            <div
                              key={`${item.title}-${movieIndex}`}
                              className="player-movie-row"
                            >
                              <span>{item.title}</span>
                              <b>₹{item.price.toFixed(1)} Cr</b>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            {tab === "more" && (
              <section className="screen">
                <div className="screen-heading">
                  <div className="welcome-kicker">GAME INFORMATION</div>
                  <h1>More</h1>
                  <p>Room settings, host controls and auction rules.</p>
                </div>

                <div className="app-card room-management-card">
                  <div className="collection-heading">
                    <h2>Room Management</h2>
                    <span>{isHost ? "HOST" : "PLAYER"}</span>
                  </div>

                  <div className="room-code-display">
                    <span>YOUR ROOM CODE</span>
                    <strong>{dbRoomCode}</strong>
                    <small>Share this code with your friends.</small>
                  </div>

                  <div className="room-management-stats">
                    <div>
                      <span>PLAYERS</span>
                      <strong>{dbPlayers.length}/20</strong>
                    </div>
                    <div>
                      <span>ROOM STATUS</span>
                      <strong>{roomStatus.toUpperCase()}</strong>
                    </div>
                  </div>

                  {isHost && (
                    <div className="host-controls">
                      <h3>Host Controls</h3>

                      <label className="app-field">
                        <span>Bidding timer (5–300 seconds)</span>
                        <input
                          className="input"
                          type="number"
                          min={5}
                          max={300}
                          value={timerInput}
                          onChange={(e) => setTimerInput(e.target.value)}
                        />
                      </label>

                      {roomStatus === "lobby" && (
                        <button
                          className="btn app-primary-button"
                          onClick={handleStartAuction}
                          disabled={startingAuction}
                        >
                          {startingAuction
                            ? "STARTING..."
                            : "START AUCTION"}
                        </button>
                      )}

                      {roomStatus === "live" && (
                        <button
                          className="btn2 app-secondary-button"
                          onClick={handleChangeTimer}
                          disabled={changingTimer}
                        >
                          {changingTimer
                            ? "UPDATING..."
                            : "UPDATE BIDDING TIMER"}
                        </button>
                      )}

                      <button
                        className="btn2 app-secondary-button"
                        onClick={handleEndAuction}
                        disabled={endingAuction || roomLoading}
                        style={{
                          borderColor: "#ef4444",
                          color: "#ff7777",
                        }}
                      >
                        {endingAuction ? "ENDING ROOM..." : "END AUCTION"}
                      </button>
                    </div>
                  )}

                  {!isHost && (
                    <div className="waiting-host">
                      Only the room host can manage auction settings.
                    </div>
                  )}

                  <button
                    className="btn2 app-secondary-button"
                    onClick={handleRefreshPlayers}
                    disabled={roomLoading || endingAuction}
                  >
                    REFRESH ROOM INFORMATION
                  </button>
                </div>

                <div className="app-card rules-card">
                  <div className="collection-heading">
                    <h2>Auction Rules</h2>
                    <span>HOW TO PLAY</span>
                  </div>

                  <ul className="rules-list">
                    <li>Up to 20 production houses can join a room.</li>
                    <li>Each production house starts with ₹250 crore.</li>
                    <li>The host can start with fewer than 20 players.</li>
                    <li>Each house can acquire up to 25 movies.</li>
                    <li>The first bid starts at the movie's base price.</li>
                    <li>Bid increments are ₹0.5 crore.</li>
                    <li>The timer resets after every valid bid.</li>
                    <li>
                      Movies are automatically sold or marked unsold when time
                      expires.
                    </li>
                    <li>
                      The result announcement and transition take five seconds
                      in total.
                    </li>
                    <li>The next movie starts automatically after the result.</li>
                    <li>Unsold movies can return in a second round.</li>
                    <li>Game ratings are subjective scoring values.</li>
                  </ul>
                </div>

                <div className="app-card about-card">
                  <div className="welcome-kicker">THE BATTLE OF PRODUCERS</div>
                  <h2>KOLLYWOOD AUCTION 2026</h2>
                  <p>Build your dream Tamil cinema production house.</p>
                  <span>MULTIPLAYER AUCTION EXPERIENCE</span>
                </div>
              </section>
            )}
          </div>

          <nav className="bottom-navigation">
            {navigation.map((item) => (
              <button
                key={item.id}
                className={`nav-item ${tab === item.id ? "active" : ""}`}
                onClick={() => setTab(item.id)}
                aria-label={item.label}
                aria-current={tab === item.id ? "page" : undefined}
              >
                <span className="nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              </button>
            ))}
          </nav>
        </>
      )}

      {joined && roomStatus === "live" && auctionState?.phase === "result" && (
        <div className="result-screen-overlay">
          <div
            className={`result-card ${
              auctionState.result_status === "sold"
                ? "result-sold"
                : "result-unsold"
            }`}
          >
            {auctionState.result_status === "sold" ? (
              <>
                <div className="result-kicker">🎉 HAMMER FALLS</div>
                <h2>MOVIE SOLD!</h2>
                <div className="result-divider" />
                <span className="result-small-label">SOLD TO</span>
                <strong className="result-house">
                  {resultPlayer?.house_name || "Winning Production House"}
                </strong>
                <span className="result-producer">
                  {resultPlayer?.display_name || "Winning producer"}
                </span>
                <div className="result-price">
                  ₹{Number(auctionState.result_price || 0).toFixed(1)} Cr
                </div>
              </>
            ) : (
              <>
                <div className="result-kicker">AUCTION RESULT</div>
                <h2>MOVIE UNSOLD</h2>
                <div className="result-divider" />
                <p>No valid bids were received for this movie.</p>
              </>
            )}

            <div className="result-countdown">
              <span>NEXT MOVIE STARTING IN</span>
              <strong>{resultSeconds}s</strong>
            </div>
          </div>
        </div>
      )}

      {joined && notice && (
        <div className="app-toast" role="status">
          {notice}
        </div>
      )}
    </main>
  );
}
