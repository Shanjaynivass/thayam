// --- Game Logic: Thayam ---

// --- Game State ---
const faces = [1, 2, 3, 0];
const extraRolls = [1, 5, 6, 12];
const maxRolls = 5;

// Dynamic Player System
let totalPlayers = 4;
let activePlayersList = ['p1', 'p2', 'p3', 'p4'];
let activePlayerIndex = 0; // Index in activePlayersList
let aiPlayers = []; // List of player IDs controlled by computer
let aiDifficulty = 'medium'; // AI difficulty setting ('easy', 'medium', 'hard')

// User Customization Profile Schema
let userProfile = { username: 'Player 1', avatarSeed: 'Felix' };

let localPlayersConfig = {
    p1: { username: 'Player 1', avatarSeed: 'Felix' },
    p2: { username: 'Player 2', avatarSeed: 'Aneka' },
    p3: { username: 'Player 3', avatarSeed: 'Jack' },
    p4: { username: 'Player 4', avatarSeed: 'Bella' }
};

// Networking Variables (P2P multiplayer via PeerJS)
let peer = null;
let conn = null; // Client: connection to Host. Host: unused/general.
let isOnlineGame = false;
let myOnlinePid = null;
let isReceivingRemoteMove = false;
let predeterminedD1 = null;
let predeterminedD2 = null;

// Star Topology Multiplayer State
let onlineConns = []; // Host only: tracks client connections { conn, pid }
let onlinePlayers = {}; // Maps active PIDs to user profiles { username, avatarSeed }

// ==========================================
// 1. SOUND SYSTEM & AUDIO CONFIGURATION
// ==========================================
// Audio Context for Fallback Synth
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

// Define the audio links based on your uploaded filenames
const soundEffects = {
    start: new Audio('assets/game-start.wav'),
    roll:  new Audio('assets/dice-roll.wav'),
    move:  new Audio('assets/token-move.wav'),
    safe:  new Audio('assets/token-safe.wav'),
    kill:  new Audio('assets/token-kill.wav'),
    home:  new Audio('assets/token-home.wav'),
    select: new Audio('assets/token-select.wav'),
    bgm: new Audio('assets/game-bgm.wav') // User provided file
};

// Configure BGM
soundEffects.bgm.loop = true;
soundEffects.bgm.volume = 0.4;

// Audio Configuration Flags
let isBGMEnabled = true;
let isSFXEnabled = true;

// --- Synth BGM Fallback ---
let bgmInterval = null;

function playSynthBGM() {
    if (!isBGMEnabled) return; // double check

    if (audioCtx.state === 'suspended') audioCtx.resume();
    stopSynthBGM(); // clear previous

    const notes = [261.63, 329.63, 392.00, 523.25, 392.00, 329.63]; // C-E-G-C-G-E
    let noteIdx = 0;

    bgmInterval = setInterval(() => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.value = notes[noteIdx];
        osc.type = 'sine';
        
        gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.5);

        noteIdx = (noteIdx + 1) % notes.length;
    }, 500);
}

function stopSynthBGM() {
    if (bgmInterval) clearInterval(bgmInterval);
    bgmInterval = null;
}
// --------------------------



let isMusicPlaying = false;
let useSynthForBGM = false;

function startMusic() {
    if (isMusicPlaying) return;
    if (!isBGMEnabled) return;

    // Try file first
    if (!useSynthForBGM) {
        const playPromise = soundEffects.bgm.play();
        if (playPromise !== undefined) {
            playPromise.then(() => {
                isMusicPlaying = true;
            }).catch(error => {
                console.warn("BGM File failed/blocked, switching to Synth.", error);
                useSynthForBGM = true;
                playSynthBGM();
                isMusicPlaying = true;
            });
        }
    } else {
        playSynthBGM();
        isMusicPlaying = true;
    }
}

function stopMusic() {
    isMusicPlaying = false;
    soundEffects.bgm.pause();
    soundEffects.bgm.currentTime = 0;
    stopSynthBGM();
}





// Audio Global Volumes
let sfxVolume = 1.0;

function updateBGMVolume(val) {
    const volume = val / 100;
    soundEffects.bgm.volume = volume;
    document.getElementById('bgm-val').innerText = val + '%';
    
    // Auto-enable/disable based on volume
    if (volume > 0) {
        if (!isBGMEnabled || !isMusicPlaying) {
            isBGMEnabled = true;
            startMusic();
        }
    } else {
        // Mute effective
        isBGMEnabled = false;
        stopMusic();
    }
}

function updateSFXVolume(val) {
    sfxVolume = val / 100;
    document.getElementById('sfx-val').innerText = val + '%';
    // isSFXEnabled is effectively true if volume > 0
    isSFXEnabled = (sfxVolume > 0);
    
    if (isSFXEnabled) playSound('roll'); // Feedback
}

window.setAIDifficulty = function(difficulty, btn) {
    aiDifficulty = difficulty;
    document.querySelectorAll('.difficulty-btn').forEach(b => {
        b.classList.remove('selected-difficulty');
    });
    if (btn) {
        btn.classList.add('selected-difficulty');
    }
    showToast(`AI Difficulty set to ${difficulty.toUpperCase()}`, "info");
}

// Function to play a sound by name (Updated with Volume)
function playSound(name) {
    if (name === 'bgm') return;
    
    if (!isSFXEnabled || sfxVolume === 0) return;

    if (soundEffects[name]) {
        try {
            soundEffects[name].volume = sfxVolume; // Apply global SFX volume
            soundEffects[name].currentTime = 0; 
            soundEffects[name].play().catch(() => {});
        } catch(e) {}
    }
}


// ==========================================
// 2. UI & MENU LOGIC
// ==========================================

// Custom non-blocking Toast Notification system
function showToast(message, type = 'info', duration = 3000) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    // Choose icon based on type
    let iconHTML = '';
    if (type === 'success') {
        iconHTML = '<i class="fa-solid fa-circle-check" style="color: #10b981;"></i>';
    } else if (type === 'error') {
        iconHTML = '<i class="fa-solid fa-circle-xmark" style="color: #ef4444;"></i>';
    } else if (type === 'warning') {
        iconHTML = '<i class="fa-solid fa-triangle-exclamation" style="color: #f59e0b;"></i>';
    } else if (type === 'kill') {
        iconHTML = '<i class="fa-solid fa-skull" style="color: #ec4899; animation: pulse-shake 0.5s;"></i>';
    } else {
        iconHTML = '<i class="fa-solid fa-circle-info" style="color: #3b82f6;"></i>';
    }

    toast.innerHTML = `${iconHTML}<span>${message}</span>`;
    container.appendChild(toast);

    // Auto remove with transition
    setTimeout(() => {
        toast.classList.add('removing');
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
        // Fallback if animationend doesn't fire
        setTimeout(() => {
            if (toast.parentElement) toast.remove();
        }, 500);
    }, duration);
}

// LocalStorage Stats Management
let matchResultRecorded = false;

function loadStats() {
    let stats = localStorage.getItem('thayam_game_stats');
    if (!stats) {
        // Start at 0 wins and 0 losses for a fresh system
        stats = { wins: 0, losses: 0 };
        localStorage.setItem('thayam_game_stats', JSON.stringify(stats));
    } else {
        try {
            stats = JSON.parse(stats);
            if (typeof stats.wins !== 'number' || typeof stats.losses !== 'number') {
                stats = { wins: 0, losses: 0 };
            }
        } catch (e) {
            stats = { wins: 0, losses: 0 };
        }
    }
    return stats;
}

function updateStatsUI(stats = null) {
    if (!stats) stats = loadStats();
    const winsEl = document.getElementById('stat-wins');
    const lossesEl = document.getElementById('stat-losses');
    const totalEl = document.getElementById('stat-total');
    
    if (winsEl) winsEl.innerText = stats.wins;
    if (lossesEl) lossesEl.innerText = stats.losses;
    if (totalEl) totalEl.innerText = stats.wins + stats.losses;
}

function recordMatchResult(isWin) {
    if (matchResultRecorded) return;
    matchResultRecorded = true;
    
    const stats = loadStats();
    if (isWin) {
        stats.wins++;
        showToast("Match won! Stats updated.", "success");
    } else {
        stats.losses++;
        showToast("Match lost. Stats updated.", "error");
    }
    localStorage.setItem('thayam_game_stats', JSON.stringify(stats));
    updateStatsUI(stats);
}

function openSettings() {
    document.getElementById('settings-modal').style.display = 'flex';
}

function openMenuSection(section) {
    // Hide all right-panel sections
    const contents = document.querySelectorAll('.right-panel-content');
    contents.forEach(el => el.style.display = 'none');

    const exitBtn = document.getElementById('exit-btn');

    // Show selected
    if (section === 'local') {
        document.getElementById('local-menu-view').style.display = 'flex';
        if (exitBtn && !gameStarted) exitBtn.style.display = 'grid';
    } else if (section === 'online') {
        document.getElementById('online-menu-view').style.display = 'flex';
        if (exitBtn && !gameStarted) exitBtn.style.display = 'grid';
    } else if (section === 'computer') {
        document.getElementById('computer-menu-view').style.display = 'flex';
        if (exitBtn && !gameStarted) exitBtn.style.display = 'grid';
    } else if (section === 'tagteam') {
        document.getElementById('tagteam-menu-view').style.display = 'flex';
        if (exitBtn && !gameStarted) exitBtn.style.display = 'grid';
    } else {
        // Default / Placeholder for future columns
        document.getElementById('menu-placeholder').style.display = 'flex';
        if (exitBtn && !gameStarted) exitBtn.style.display = 'none';
    }

    if (section !== 'default' && window.history && window.history.pushState) {
        window.history.pushState({ section }, '');
    }
}

function editPlayerName() {
    const currentName = document.getElementById('pvc-player-name').innerText;
    showCustomPrompt("Enter Player Name:", currentName, (newName) => {
        if (newName && newName.trim() !== "") {
            document.getElementById('pvc-player-name').innerText = newName.trim();
            // Sync with profile name
            userProfile.username = newName.trim();
            localPlayersConfig.p1.username = newName.trim();
            localStorage.setItem('thayam_user_profile', JSON.stringify(userProfile));
            localStorage.setItem('thayam_local_players_config', JSON.stringify(localPlayersConfig));
            updateUserProfileUI();
            showToast("Username updated!", "success");
        }
    });
}

function closeSettings() {
    document.getElementById('settings-modal').style.display = 'none';
}

// --- Menu Handlers ---

function toggleNotif() {
    const btn = document.getElementById('notif-toggle');
    if (btn.classList.contains('on')) {
        btn.classList.remove('on');
        btn.classList.add('off');
        btn.innerText = "OFF";
    } else {
        btn.classList.remove('off');
        btn.classList.add('on');
        btn.innerText = "ON";
    }
}

// --- Winner Modal Logic ---
function showWinnerModal(pid) {
    const modal = document.getElementById('winner-modal');
    const title = document.getElementById('winner-title');
    const avatar = document.getElementById('winner-avatar');
    const name = document.getElementById('winner-name');
    
    const winnerName = getPlayerName(pid);
    const color = getPColor(pid);
    
    modal.style.display = 'flex';
    title.style.color = color === 'yellow' ? '#f1c40f' : color === 'red' ? '#ef4444' : color === 'blue' ? '#3b82f6' : '#10b981';
    
    name.innerText = winnerName;
    
    // Style avatar
    let avatarSeed = null;
    if (isOnlineGame) {
        if (onlinePlayers[pid]) avatarSeed = onlinePlayers[pid].avatarSeed;
    } else {
        if (pid === 'p1') {
            avatarSeed = userProfile.avatarSeed;
        } else if (pid === 'p2') {
            avatarSeed = localPlayersConfig.p2.avatarSeed;
        } else if (pid === 'p3' && !isVsComputer) {
            avatarSeed = localPlayersConfig.p3.avatarSeed;
        } else if (pid === 'p4') {
            avatarSeed = localPlayersConfig.p4.avatarSeed;
        }
    }

    if (avatarSeed) {
        const avatarUrl = `https://api.dicebear.com/7.x/adventurer/svg?seed=${avatarSeed}`;
        avatar.innerHTML = `<img src="${avatarUrl}" style="width: 100%; height: 100%; border-radius: 50%;">`;
        avatar.style.background = 'transparent';
    } else {
        avatar.innerHTML = `<i class="fa-solid fa-trophy" style="font-size: 2rem;"></i>`;
        avatar.style.background = color === 'yellow' ? '#f1c40f' : color === 'red' ? '#ef4444' : color === 'blue' ? '#3b82f6' : '#10b981';
        avatar.style.color = '#fff';
    }
    
    playSound('home');

    // Record stats based on whether P1 (Guest/Human) won or lost
    if (pid === 'p1') {
        recordMatchResult(true);
    } else {
        recordMatchResult(false);
    }
}

function closeWinnerModal() {
    document.getElementById('winner-modal').style.display = 'none';
}

function goToMainMenu() {
    returnToMainMenu();
}

function rematchGame() {
    closeWinnerModal();
    
    // 1. Reset Data
    ['p1','p2','p3','p4'].forEach(pid => {
        tokenPositions[pid] = [0,0,0,0];
        playerStats[pid].cuts = 0;
        
        // Reset Tokens to Base
        const baseClass = getBaseClass(pid);
        const base = document.querySelector(`.${baseClass}`);
        
        for(let i=1; i<=4; i++) {
             const token = document.getElementById(`t-${pid}-${i}`);
             if(token) {
                 token.classList.remove('victory-active', 'jumping', 'retreating');
                 // Remove from current parent
                 if(token.parentElement) token.parentElement.removeChild(token);
                 
                 // Append back to base slot
                 // Assuming base children order: 0->slot1, 1->slot2, etc.
                 const slot = base.children[i-1]; 
                 if(slot) slot.appendChild(token);
             }
        }
        
        // UI Resets
        const killInd = document.getElementById(`${pid}-kill`);
        if(killInd) killInd.style.display = 'none';
        
        const d1 = document.getElementById(`${pid}-d1`);
        const d2 = document.getElementById(`${pid}-d2`);
        if(d1) d1.style.transform = 'rotateX(0deg) rotateY(0deg)';
        if(d2) d2.style.transform = 'rotateX(0deg) rotateY(0deg)';

        // Reset Buffer
        turnState.rolls = [];
        turnState.usedRolls = [];
        updateBufferUI(pid); 
    });
    
    // 2. Reset Turn State
    turnState = { rolls: [], canRoll: true, usedRolls: [], selectedRollIndex: null, selectedRollValue: null };
    activePlayerIndex = 0;
    
    // 3. Restart
    startGame(totalPlayers, isVsComputer, isTagTeam);
}





function openRuleBook() {
    document.getElementById('rules-modal').style.display = 'flex';
}

function closeRuleBook() {
    document.getElementById('rules-modal').style.display = 'none';
}

function openHelpSupport() {
    showToast("For support, please contact: support@thayamgame.com (v1.0.0)", "info", 5000);
}

// --- Responsive Laptop Layout Scaler ---
function scaleLaptopLayout() {
    const wrapper = document.getElementById('game-wrapper');
    if (!wrapper) return;

    // Reference dimensions of the desktop/laptop layout
    const refWidth = 1108;
    const refHeight = 680;

    // Viewport with safe padding
    const padding = 16;
    const availWidth = Math.max(280, window.innerWidth - padding);
    const availHeight = Math.max(280, window.innerHeight - padding);

    // Calculate proportional scale to fit any screen
    const scale = Math.min(availWidth / refWidth, availHeight / refHeight, 1.15);

    wrapper.style.setProperty('--game-scale', scale.toFixed(4));
    wrapper.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(4)})`;
    wrapper.style.transformOrigin = 'center center';
}

// Window resize & orientation listeners
window.addEventListener('resize', scaleLaptopLayout);
window.addEventListener('orientationchange', () => setTimeout(scaleLaptopLayout, 100));
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scaleLaptopLayout);
} else {
    scaleLaptopLayout();
}

// Safe no-op for backwards compatibility
function togglePlayerCardAccordion() {}
window.togglePlayerCardAccordion = togglePlayerCardAccordion;
window.scaleLaptopLayout = scaleLaptopLayout;

// ==========================================
// 3. GAME STATE & DATA STRUCTURES
// ==========================================
// Token State
let tokenPositions = {
    'p1': [0, 0, 0, 0],
    'p2': [0, 0, 0, 0],
    'p3': [0, 0, 0, 0],
    'p4': [0, 0, 0, 0]
};

// Player Stats (Track Cuts)
let playerStats = {
    'p1': { cuts: 0 },
    'p2': { cuts: 0 },
    'p3': { cuts: 0 },
    'p4': { cuts: 0 }
};

let turnState = {
    rolls: [],
    canRoll: true,
    usedRolls: [],
    selectedRollIndex: null,
    selectedRollValue: null
};

// ==========================================
// 4. BOARD TOPOLOGY & PURE DATA STRUCTURES
// ==========================================

// Safe Zone Cell IDs (Cells with Stars giving immunity from capture)
const SAFE_ZONE_CELLS = new Set([
    'c-0-1', 'c-5-1',   // Top arm safe zones
    'c-7-0', 'c-7-5',   // Left arm safe zones
    'c-7-9', 'c-7-14',  // Right arm safe zones
    'c-9-1', 'c-14-1',  // Bottom arm safe zones
    'tab-tl', 'tab-tr', 'tab-bl', 'tab-br' // 4 Corner transition tabs
]);

// Arm coordinates and board geometry (pure JavaScript data structure)
const BOARD_ARMS = {
    top: {
        id: 'top-arm',
        name: 'Top Arm',
        player: 'p3',
        color: 'yellow',
        gridBounds: { rowStart: 0, rowEnd: 5, colStart: 6, colEnd: 8 },
        cells: [
            { id: 'c-0-2', row: 0, col: 8 }, { id: 'c-0-1', row: 0, col: 7, isSafe: true }, { id: 'c-0-0', row: 0, col: 6, isHi: true },
            { id: 'c-1-2', row: 1, col: 8 }, { id: 'c-1-1', row: 1, col: 7 }, { id: 'c-1-0', row: 1, col: 6 },
            { id: 'c-2-2', row: 2, col: 8 }, { id: 'c-2-1', row: 2, col: 7 }, { id: 'c-2-0', row: 2, col: 6 },
            { id: 'c-3-2', row: 3, col: 8 }, { id: 'c-3-1', row: 3, col: 7 }, { id: 'c-3-0', row: 3, col: 6 },
            { id: 'c-4-2', row: 4, col: 8 }, { id: 'c-4-1', row: 4, col: 7 }, { id: 'c-4-0', row: 4, col: 6 },
            { id: 'c-5-2', row: 5, col: 8 }, { id: 'c-5-1', row: 5, col: 7, isSafe: true }, { id: 'c-5-0', row: 5, col: 6 }
        ]
    },
    left: {
        id: 'left-arm',
        name: 'Left Arm',
        player: 'p2',
        color: 'blue',
        gridBounds: { rowStart: 6, rowEnd: 8, colStart: 0, colEnd: 5 },
        cells: [
            { id: 'c-6-0', row: 6, col: 0, isHi: true }, { id: 'c-6-1', row: 6, col: 1 }, { id: 'c-6-2', row: 6, col: 2 }, { id: 'c-6-3', row: 6, col: 3 }, { id: 'c-6-4', row: 6, col: 4 }, { id: 'c-6-5', row: 6, col: 5 },
            { id: 'c-7-0', row: 7, col: 0, isSafe: true }, { id: 'c-7-1', row: 7, col: 1 }, { id: 'c-7-2', row: 7, col: 2 }, { id: 'c-7-3', row: 7, col: 3 }, { id: 'c-7-4', row: 7, col: 4 }, { id: 'c-7-5', row: 7, col: 5, isSafe: true },
            { id: 'c-8-0', row: 8, col: 0 }, { id: 'c-8-1', row: 8, col: 1 }, { id: 'c-8-2', row: 8, col: 2 }, { id: 'c-8-3', row: 8, col: 3 }, { id: 'c-8-4', row: 8, col: 4 }, { id: 'c-8-5', row: 8, col: 5 }
        ]
    },
    right: {
        id: 'right-arm',
        name: 'Right Arm',
        player: 'p4',
        color: 'red',
        gridBounds: { rowStart: 6, rowEnd: 8, colStart: 9, colEnd: 14 },
        cells: [
            { id: 'c-6-9', row: 6, col: 9 }, { id: 'c-6-10', row: 6, col: 10 }, { id: 'c-6-11', row: 6, col: 11 }, { id: 'c-6-12', row: 6, col: 12 }, { id: 'c-6-13', row: 6, col: 13 }, { id: 'c-6-14', row: 6, col: 14 },
            { id: 'c-7-9', row: 7, col: 9, isSafe: true }, { id: 'c-7-10', row: 7, col: 10 }, { id: 'c-7-11', row: 7, col: 11 }, { id: 'c-7-12', row: 7, col: 12 }, { id: 'c-7-13', row: 7, col: 13 }, { id: 'c-7-14', row: 7, col: 14, isSafe: true },
            { id: 'c-8-9', row: 8, col: 9 }, { id: 'c-8-10', row: 8, col: 10 }, { id: 'c-8-11', row: 8, col: 11 }, { id: 'c-8-12', row: 8, col: 12 }, { id: 'c-8-13', row: 8, col: 13 }, { id: 'c-8-14', row: 8, col: 14, isHi: true }
        ]
    },
    bottom: {
        id: 'bottom-arm',
        name: 'Bottom Arm',
        player: 'p1',
        color: 'green',
        gridBounds: { rowStart: 9, rowEnd: 14, colStart: 6, colEnd: 8 },
        cells: [
            { id: 'c-9-2', row: 9, col: 8 }, { id: 'c-9-1', row: 9, col: 7, isSafe: true }, { id: 'c-9-0', row: 9, col: 6 },
            { id: 'c-10-2', row: 10, col: 8 }, { id: 'c-10-1', row: 10, col: 7 }, { id: 'c-10-0', row: 10, col: 6 },
            { id: 'c-11-2', row: 11, col: 8 }, { id: 'c-11-1', row: 11, col: 7 }, { id: 'c-11-0', row: 11, col: 6 },
            { id: 'c-12-2', row: 12, col: 8 }, { id: 'c-12-1', row: 12, col: 7 }, { id: 'c-12-0', row: 12, col: 6 },
            { id: 'c-13-2', row: 13, col: 8 }, { id: 'c-13-1', row: 13, col: 7 }, { id: 'c-13-0', row: 13, col: 6 },
            { id: 'c-14-2', row: 14, col: 8, isHi: true }, { id: 'c-14-1', row: 14, col: 7, isSafe: true }, { id: 'c-14-0', row: 14, col: 6 }
        ]
    },
    tabs: [
        { id: 'tab-tl', name: 'Top-Left Tab', corner: 'tl', isSafe: true },
        { id: 'tab-tr', name: 'Top-Right Tab', corner: 'tr', isSafe: true },
        { id: 'tab-bl', name: 'Bottom-Left Tab', corner: 'bl', isSafe: true },
        { id: 'tab-br', name: 'Bottom-Right Tab', corner: 'br', isSafe: true }
    ],
    bases: {
        p1: { id: 'base-bl', name: 'Green Base', player: 'p1', color: 'green', corner: 'bottom-left' },
        p2: { id: 'base-tl', name: 'Blue Base', player: 'p2', color: 'blue', corner: 'top-left' },
        p3: { id: 'base-tr', name: 'Yellow Base', player: 'p3', color: 'yellow', corner: 'top-right' },
        p4: { id: 'base-br', name: 'Red Base', player: 'p4', color: 'red', corner: 'bottom-right' }
    },
    center: {
        id: 'center-home',
        name: 'Center Home (Pazham)',
        gridBounds: { rowStart: 6, rowEnd: 8, colStart: 6, colEnd: 8 }
    }
};

// O(1) Fast Cell Attribute Lookup Map
const CELL_ATTRIBUTES = {};

// Initialize cell attributes mapping
(function initCellAttributes() {
    ['top', 'left', 'right', 'bottom'].forEach(armKey => {
        const arm = BOARD_ARMS[armKey];
        arm.cells.forEach(cell => {
            CELL_ATTRIBUTES[cell.id] = {
                id: cell.id,
                arm: armKey,
                row: cell.row,
                col: cell.col,
                isSafe: !!cell.isSafe,
                isHi: !!cell.isHi
            };
        });
    });

    BOARD_ARMS.tabs.forEach(tab => {
        CELL_ATTRIBUTES[tab.id] = {
            id: tab.id,
            arm: 'tab',
            corner: tab.corner,
            isSafe: true,
            isHi: false
        };
    });

    CELL_ATTRIBUTES['center-home'] = {
        id: 'center-home',
        arm: 'center',
        isSafe: true,
        isHi: false,
        isHome: true
    };
})();

// Pure helper: Get metadata for any cell without querying the DOM
function getCellMetadata(cellId) {
    if (!cellId) return null;
    return CELL_ATTRIBUTES[cellId] || null;
}

// Pure state helper: Returns all tokens located at a specific cell based purely on game state
function getTokensAtCell(cellId, state = tokenPositions) {
    if (!cellId || cellId === 'center-home') return [];
    const tokens = [];
    const playersToCheck = (typeof activePlayersList !== 'undefined' && activePlayersList.length > 0)
        ? activePlayersList 
        : Object.keys(state);

    for (const pid of playersToCheck) {
        const positions = state[pid];
        if (!positions) continue;
        for (let tIdx = 0; tIdx < positions.length; tIdx++) {
            const pos = positions[tIdx];
            if (pos > 0 && paths[pid] && paths[pid][pos - 1] === cellId) {
                tokens.push({
                    pid: pid,
                    tokenIndex: tIdx,
                    tokenNumber: tIdx + 1,
                    tokenId: `t-${pid}-${tIdx + 1}`
                });
            }
        }
    }
    return tokens;
}

// Helper: Check if two players are teammates in Tag Team mode
function areTeammates(pid1, pid2) {
    // Team 1: p1 (Green) & p3 (Yellow)
    // Team 2: p2 (Blue) & p4 (Red)
    if ((pid1 === 'p1' || pid1 === 'p3') && (pid2 === 'p1' || pid2 === 'p3')) return true;
    if ((pid1 === 'p2' || pid1 === 'p4') && (pid2 === 'p2' || pid2 === 'p4')) return true;
    return false;
}

// Pure helper: Validate a move purely from game state without touching DOM
function validateMoveState(pid, tokenIndex, steps, state = tokenPositions, stats = playerStats, isTagTeamMatch = isTagTeam) {
    if (!state[pid] || tokenIndex < 0 || tokenIndex >= 4) {
        return { valid: false, reason: "Invalid token or player." };
    }
    const currentPos = state[pid][tokenIndex];
    let newPos = 0;

    // 1. Entry Rule (Must roll a 1 / Thayam to enter from base)
    if (currentPos === 0) {
        if (steps !== 1) return { valid: false, reason: "Must roll a 1 (Thayam) to enter!" };
        newPos = 1;
    } else {
        newPos = currentPos + steps;
    }

    // 2. Overshoot check
    if (newPos > paths[pid].length) return { valid: false, reason: "Move overshoots the path." };

    // 3. Inner Path Gate Rule (requires at least 1 cut to unlock)
    const innerThreshold = paths[pid].length - 7;
    const cuts = stats[pid] ? stats[pid].cuts : 0;
    if (newPos > innerThreshold && cuts === 0) {
        return { valid: false, reason: "You must cut an opponent's token to enter the Inner Path!" };
    }

    // 4. Safe Zone Exclusive Occupancy Rule
    const targetId = paths[pid][newPos - 1];
    if (targetId && isSafeZone(targetId)) {
        const occupyingTokens = getTokensAtCell(targetId, state);
        for (const occ of occupyingTokens) {
            const isTeammate = isTagTeamMatch && areTeammates(pid, occ.pid);
            if (occ.pid !== pid && !isTeammate) {
                return { valid: false, reason: "Safe zone is exclusively occupied by another player!" };
            }
        }
    }

    return { valid: true, newPos, targetId };
}

// Pure helper: Simulate a move on an immutable state clone without touching DOM
function simulateMoveState(pid, tokenIndex, steps, state = tokenPositions, stats = playerStats, isTagTeamMatch = isTagTeam) {
    const validation = validateMoveState(pid, tokenIndex, steps, state, stats, isTagTeamMatch);
    if (!validation.valid) {
        return { success: false, reason: validation.reason };
    }

    const nextState = {
        p1: [...state.p1],
        p2: [...state.p2],
        p3: [...state.p3],
        p4: [...state.p4]
    };
    const nextStats = {
        p1: { cuts: stats.p1.cuts },
        p2: { cuts: stats.p2.cuts },
        p3: { cuts: stats.p3.cuts },
        p4: { cuts: stats.p4.cuts }
    };

    const targetCellId = validation.targetId;
    const cuts = [];

    if (!isSafeZone(targetCellId) && targetCellId !== 'center-home') {
        const occupants = getTokensAtCell(targetCellId, nextState);
        for (const occ of occupants) {
            const isTeammate = isTagTeamMatch && areTeammates(pid, occ.pid);
            if (occ.pid !== pid && !isTeammate) {
                nextState[occ.pid][occ.tokenIndex] = 0;
                cuts.push({ pid: occ.pid, tokenIndex: occ.tokenIndex, tokenNumber: occ.tokenNumber });
            }
        }
    }

    if (cuts.length > 0) {
        nextStats[pid].cuts += cuts.length;
    }

    nextState[pid][tokenIndex] = validation.newPos;

    return {
        success: true,
        state: nextState,
        stats: nextStats,
        newPos: validation.newPos,
        targetCellId,
        cuts
    };
}

// --- PATH DEFINITIONS ---
// Player Assignments:
// - P1: Green (Starts at BL / Bottom Left, runs Bottom Arm)
// - P2: Blue (Starts at TL / Top Left, runs Left Arm)
// - P3: Yellow (Starts at TR / Top Right, runs Top Arm)
// - P4: Red (Starts at BR / Bottom Right, runs Right Arm)
const paths = {
    'p3': [ // Yellow - Top Arm
        "c-5-1", "c-4-1", "c-3-1", "c-2-1", "c-1-1", "c-0-1", "c-0-0", "c-1-0", "c-2-0", "c-3-0", "c-4-0", "c-5-0", "tab-tr", "c-6-9", "c-6-10", "c-6-11", "c-6-12", "c-6-13", "c-6-14", "c-7-14", "c-8-14", "c-8-13", "c-8-12", "c-8-11", "c-8-10", "c-8-9", "tab-br", "c-9-0", "c-10-0", "c-11-0", "c-12-0", "c-13-0", "c-14-0", "c-14-1", "c-14-2", "c-13-2", "c-12-2", "c-11-2", "c-10-2", "c-9-2", "tab-bl", "c-8-5", "c-8-4", "c-8-3", "c-8-2", "c-8-1", "c-8-0", "c-7-0", "c-6-0", "c-6-1", "c-6-2", "c-6-3", "c-6-4", "c-6-5", "tab-tl", "c-5-2", "c-4-2", "c-3-2", "c-2-2", "c-1-2", "c-0-2", "c-0-1", "c-1-1", "c-2-1", "c-3-1", "c-4-1", "c-5-1", "center-home"
    ],
    'p4': [ // Red - Right Arm
        "c-7-9", "c-7-10", "c-7-11", "c-7-12", "c-7-13", "c-7-14", "c-8-14", "c-8-13", "c-8-12", "c-8-11", "c-8-10", "c-8-9", "tab-br", "c-9-0", "c-10-0", "c-11-0", "c-12-0", "c-13-0", "c-14-0", "c-14-1", "c-14-2", "c-13-2", "c-12-2", "c-11-2", "c-10-2", "c-9-2", "tab-bl", "c-8-5", "c-8-4", "c-8-3", "c-8-2", "c-8-1", "c-8-0", "c-7-0", "c-6-0", "c-6-1", "c-6-2", "c-6-3", "c-6-4", "c-6-5", "tab-tl", "c-5-2", "c-4-2", "c-3-2", "c-2-2", "c-1-2", "c-0-2", "c-0-1", "c-0-0", "c-1-0", "c-2-0", "c-3-0", "c-4-0", "c-5-0", "tab-tr", "c-6-9", "c-6-10", "c-6-11", "c-6-12", "c-6-13", "c-6-14", "c-7-14", "c-7-13", "c-7-12", "c-7-11", "c-7-10", "c-7-9", "center-home"
    ],
    'p2': [ // Blue - Left Arm
        "c-7-5", "c-7-4", "c-7-3", "c-7-2", "c-7-1", "c-7-0", "c-6-0", "c-6-1", "c-6-2", "c-6-3", "c-6-4", "c-6-5", "tab-tl", "c-5-2", "c-4-2", "c-3-2", "c-2-2", "c-1-2", "c-0-2", "c-0-1", "c-0-0", "c-1-0", "c-2-0", "c-3-0", "c-4-0", "c-5-0", "tab-tr", "c-6-9", "c-6-10", "c-6-11", "c-6-12", "c-6-13", "c-6-14", "c-7-14", "c-8-14", "c-8-13", "c-8-12", "c-8-11", "c-8-10", "c-8-9", "tab-br", "c-9-0", "c-10-0", "c-11-0", "c-12-0", "c-13-0", "c-14-0", "c-14-1", "c-14-2", "c-13-2", "c-12-2", "c-11-2", "c-10-2", "c-9-2", "tab-bl", "c-8-5", "c-8-4", "c-8-3", "c-8-2", "c-8-1", "c-8-0", "c-7-0", "c-7-1", "c-7-2", "c-7-3", "c-7-4", "c-7-5", "center-home"
    ],
    'p1': [ // Green - Bottom Arm
        "c-9-1", "c-10-1", "c-11-1", "c-12-1", "c-13-1", "c-14-1",
        "c-14-2", "c-13-2", "c-12-2", "c-11-2", "c-10-2", "c-9-2",
        "tab-bl",
        "c-8-5", "c-8-4", "c-8-3", "c-8-2", "c-8-1", "c-8-0",
        "c-7-0",
        "c-6-0", "c-6-1", "c-6-2", "c-6-3", "c-6-4", "c-6-5",
        "tab-tl",
        "c-5-2", "c-4-2", "c-3-2", "c-2-2", "c-1-2", "c-0-2",
        "c-0-1",
        "c-0-0", "c-1-0", "c-2-0", "c-3-0", "c-4-0", "c-5-0",
        "tab-tr",
        "c-6-9", "c-6-10", "c-6-11", "c-6-12", "c-6-13", "c-6-14",
        "c-7-14",
        "c-8-14", "c-8-13", "c-8-12", "c-8-11", "c-8-10", "c-8-9",
        "tab-br",
        "c-9-0", "c-10-0", "c-11-0", "c-12-0", "c-13-0", "c-14-0",
        "c-14-1", "c-13-1", "c-12-1", "c-11-1", "c-10-1", "c-9-1",
        "center-home"
    ]
};



function getBaseClass(pid) {
    if (pid === 'p1') return 'base-bl'; // Green
    if (pid === 'p2') return 'base-tl'; // Blue
    if (pid === 'p3') return 'base-tr'; // Yellow
    if (pid === 'p4') return 'base-br'; // Red
}

function getPColor(pid) {
    if (pid === 'p1') return 'green';
    if (pid === 'p2') return 'blue';
    if (pid === 'p3') return 'yellow';
    if (pid === 'p4') return 'red';
}

// ==========================================
// 5. INITIALIZATION & SETUP
// ==========================================
let isVsComputer = false;
let isTagTeam = false; // New Mode Flag
let isAIActing = false;
let gameStarted = false;

function updateGameStatus() {
    if (!gameStarted) return;

    const pid = activePlayersList[activePlayerIndex];
    if (!pid) return;

    const playerLabel = document.getElementById('game-status-player');
    const actionLabel = document.getElementById('game-status-action');
    const modeLabel = document.getElementById('game-status-mode');
    const dot = document.getElementById('game-status-dot');
    if (!playerLabel || !actionLabel || !modeLabel || !dot) return;

    const colorByPlayer = {
        p1: '#00ff6a',
        p2: '#0099ff',
        p3: '#ffcc00',
        p4: '#ff1900'
    };
    const unusedRolls = turnState.rolls.filter((_, index) => !turnState.usedRolls.includes(index)).length;

    playerLabel.textContent = `${getPlayerName(pid)}'s turn`;
    dot.style.backgroundColor = colorByPlayer[pid] || '#e2e8f0';
    dot.style.boxShadow = `0 0 12px ${colorByPlayer[pid] || '#e2e8f0'}`;

    if (turnState.selectedRollIndex !== null) {
        actionLabel.textContent = `Move a token · ${turnState.selectedRollValue} spaces`;
    } else if (turnState.canRoll) {
        actionLabel.textContent = turnState.rolls.length ? 'Roll again or choose a move' : 'Roll the dice to begin';
    } else {
        actionLabel.textContent = `Select a roll${unusedRolls ? ` · ${unusedRolls} left` : ''}`;
    }

    modeLabel.textContent = isOnlineGame
        ? 'ONLINE MATCH'
        : isVsComputer
            ? 'VS COMPUTER'
            : isTagTeam
                ? 'TAG TEAM'
                : `${activePlayersList.length} PLAYER GAME`;
}

// Initialize Game
function startGame(playerCount, vsComputer = false, tagTeam = false) {
    totalPlayers = playerCount;
    isVsComputer = vsComputer;
    isTagTeam = tagTeam;
    isAIActing = false;
    gameStarted = true;
    matchResultRecorded = false; // Reset for new match
    
    // Initialize AI players
    if (vsComputer) {
        aiPlayers = ['p3']; // Yellow player is computer in vs-computer mode
    } else {
        aiPlayers = [];
    }
    
    // Define player subsets
    if (playerCount === 2) {
        activePlayersList = isOnlineGame ? ['p1', 'p2'] : ['p1', 'p3'];
    } else if (playerCount === 3) {
        // Green, Yellow, Red for offline; sequential for online
        activePlayersList = isOnlineGame ? ['p1', 'p2', 'p3'] : ['p1', 'p3', 'p4'];
    } else {
        activePlayersList = ['p1', 'p2', 'p3', 'p4'];
    }

    activePlayerIndex = 0;

    // UI Setup
    document.getElementById('player-selection-modal').style.display = 'none';
    const gameWrapperEl = document.getElementById('game-wrapper');
    gameWrapperEl.style.display = 'grid';
    const exitBtn = document.getElementById('exit-btn');
    if (exitBtn) exitBtn.style.display = 'grid';
    scaleLaptopLayout();
    if (window.history && window.history.pushState) {
        window.history.pushState({ inGame: true }, '');
    }
    
    // Update Active Player Cards
    ['p1', 'p2', 'p3', 'p4'].forEach(pid => {
        const card = document.getElementById(`${pid}-card`);
        const isActive = activePlayersList.includes(pid);
        const tokens = document.querySelectorAll(`.token-${getPColor(pid)}`);
        
        if (isActive) {
            card.style.display = 'flex'; // Match css flex display
            tokens.forEach(t => t.style.display = 'block');
        } else {
            card.style.display = 'none'; // Hide sidebar card
            tokens.forEach(t => t.style.display = 'none'); // Hide tokens on board
        }
    });

    updateUserProfileUI();

    if (isTagTeam) {
        showToast("Tag Team Match Started! Team 1 (Green & Yellow) vs Team 2 (Blue & Red)", "success", 4000);
    }

    playSound('start');
    startMusic();
    
    // Set initial turn UI
    document.querySelectorAll('.player-card').forEach(c => c.classList.remove('active-turn'));
    const initialPid = activePlayersList[activePlayerIndex];
    document.getElementById(`${initialPid}-card`).classList.add('active-turn');
    updateGameStatus();
}

// ==========================================
// 6. ARTIFICIAL INTELLIGENCE (CPU PLAYER)
// ==========================================
async function playComputerTurn(aiPid) {
    console.log(`AI Turn Starting for ${aiPid}...`);
    
    // 1. Roll Dice Logic
    // Loop for extra rolls
    let rolling = true;
    while(rolling) {
         await new Promise(r => setTimeout(r, 1000)); // Wait before rolling
         handleRoll(aiPid);
         await new Promise(r => setTimeout(r, 1000)); // Wait for roll animation
         
         // Check if we can roll again (handled by handleRoll updating turnState)
         if (!turnState.canRoll) {
             rolling = false;
         }
    }

    // 2. Move Logic
    // Wait a bit
    await new Promise(r => setTimeout(r, 1000)); 

    // consume rolls
    while(turnState.rolls.length > turnState.usedRolls.length) {
         // Re-evaluate available rolls each step
         const availableIndices = turnState.rolls.map((_, i) => i)
                                     .filter(i => !turnState.usedRolls.includes(i));
         
         if (availableIndices.length === 0) break;

         // AI DECISION MAKING (Heuristic)
         let bestMove = null;
         let bestScore = -Infinity;

         // Evaluate all combinations of (Roll x Token)
         for (let rIdx of availableIndices) {
             const rollVal = turnState.rolls[rIdx];
             
             for (let tIdx = 0; tIdx < 4; tIdx++) {
                 const validation = validateMove(aiPid, tIdx, rollVal);
                 
                 if (validation.valid) {
                      // Calculate Score for this move
                      let score = 0;
                      const currentPos = tokenPositions[aiPid][tIdx];
                      const newPos = currentPos === 0 ? 1 : currentPos + rollVal;
                      const targetCellId = paths[aiPid][newPos - 1];
                      
                      if (aiDifficulty === 'easy') {
                          // Easy Mode: Pick random legal moves
                          score = Math.random() * 100;
                      } else {
                          // Medium & Hard Heuristics (Pure JavaScript Evaluation)
                          let isKillMove = false;

                          // 1. Entering Board (High Priority if no tokens out)
                          if (currentPos === 0) {
                              const tokensOnBoard = tokenPositions[aiPid].filter(p => p > 0).length;
                              score += (50 - (tokensOnBoard * 5));
                          }
                          
                          // 2. Victory / Home
                          if (targetCellId === 'center-home') score += 500;
                          
                          // 3. Killing Opponent (CRITICAL for strategy - pure state evaluation)
                          if (!isSafeZone(targetCellId) && targetCellId !== 'center-home') {
                              const occupants = getTokensAtCell(targetCellId);
                              for (let occ of occupants) {
                                  const isTeammate = isTagTeam && areTeammates(aiPid, occ.pid);
                                  if (occ.pid !== aiPid && !isTeammate) {
                                      const killReward = (aiDifficulty === 'hard') ? 350 : 200;
                                      score += killReward;
                                      isKillMove = true;
                                      if (playerStats[aiPid].cuts === 0) score += 100;
                                  }
                              }
                          }
                          
                          // 4. Safe Zone
                          if (isSafeZone(targetCellId)) {
                              score += (aiDifficulty === 'hard') ? 100 : 40;
                          }
                          
                          // 5. Entering Inner Path
                          const innerThreshold = paths[aiPid].length - 7;
                          if (newPos > innerThreshold && currentPos <= innerThreshold) {
                              if (playerStats[aiPid].cuts > 0) {
                                  score += (aiDifficulty === 'hard') ? 100 : 60;
                              }
                          }

                          // 6. Progress
                          score += (newPos * 0.5);

                          // 7. Leaving Safe Zone
                          if (currentPos > 0) {
                              const currentCellId = paths[aiPid][currentPos - 1];
                              if (isSafeZone(currentCellId)) {
                                  if (!isKillMove && targetCellId !== 'center-home') {
                                      score -= 25;
                                  }
                              }
                          }
                          
                          // 8. Stacking Risk - pure state evaluation
                          if (!isSafeZone(targetCellId) && targetCellId !== 'center-home') {
                              const occupants = getTokensAtCell(targetCellId);
                              const myCount = occupants.filter(occ => occ.pid === aiPid).length;
                              if (myCount > 0) score -= 15;
                          }
                          
                          // 9. Inner Path/Victory Rush
                          if (newPos > innerThreshold) {
                              const stepsToHome = paths[aiPid].length - newPos;
                              if (stepsToHome < 10 && playerStats[aiPid].cuts > 0) {
                                  score += (20 - stepsToHome) * 5;
                              }
                          }
                          
                          // 10. Danger & Hunting Lookahead (Exclusive to Hard AI)
                          if (!isSafeZone(targetCellId) && targetCellId !== 'center-home') {
                              score -= 5;
                              
                              if (aiDifficulty === 'hard') {
                                  // Danger check: Check if opponents can strike newPos
                                  activePlayersList.forEach(oppPid => {
                                      if (oppPid !== aiPid) {
                                          tokenPositions[oppPid].forEach((oppPos) => {
                                              if (oppPos > 0) {
                                                  const oppCellId = paths[oppPid][oppPos - 1];
                                                  const oppPath = paths[oppPid];
                                                  const oppIndex = oppPath.indexOf(oppCellId);
                                                  const targetIndexOnOppPath = oppPath.indexOf(targetCellId);
                                                  if (oppIndex !== -1 && targetIndexOnOppPath !== -1 && targetIndexOnOppPath > oppIndex) {
                                                      const dist = targetIndexOnOppPath - oppIndex;
                                                      if (dist <= 6 || dist === 12) {
                                                          score -= 80; // Heavy avoidance penalty
                                                      }
                                                  }
                                              }
                                          });
                                      }
                                  });

                                  // Hunting check: Reward placing behind an opponent to setup capture
                                  activePlayersList.forEach(oppPid => {
                                      if (oppPid !== aiPid) {
                                          tokenPositions[oppPid].forEach((oppPos) => {
                                              if (oppPos > 0) {
                                                  const oppCellId = paths[oppPid][oppPos - 1];
                                                  const myIndexOnMyPath = newPos - 1;
                                                  const targetIndexOnMyPath = paths[aiPid].indexOf(oppCellId);
                                                  if (targetIndexOnMyPath !== -1 && targetIndexOnMyPath > myIndexOnMyPath) {
                                                      const dist = targetIndexOnMyPath - myIndexOnMyPath;
                                                      if (dist <= 6 || dist === 12) {
                                                          score += 30; // Hunt encouragement
                                                      }
                                                  }
                                              }
                                          });
                                      }
                                  });
                              }
                          }

                          // 11. Randomness
                          if (aiDifficulty !== 'hard') {
                              score += Math.random() * 10;
                          }

                          // 12. Progress Delta
                          score += (rollVal * 2);
                      }

                     if (score > bestScore) {
                         bestScore = score;
                         bestMove = { rIdx, rollVal, tIdx };
                     }
                 }
             }
         }

         if (bestMove) {
              isAIActing = true; // Block user
              // Apply Best Move
              selectRollToMove(bestMove.rIdx, bestMove.rollVal);
              
              const token = document.getElementById(`t-${aiPid}-${bestMove.tIdx+1}`);
              handleTokenClick(token);
              
              // Wait for animation
              await waitForAnimation(); 
         } else {
             // No valid moves possible for remaining rolls
             break;
         }
         await new Promise(r => setTimeout(r, 800));
    }
    
    isAIActing = false; // Release
    // Turn should end automatically via checkTurnComplete
}

function waitForAnimation() {
    return new Promise(resolve => {
        const check = setInterval(() => {
            if (!isAnimating) {
                clearInterval(check);
                resolve();
            }
        }, 100);
    });
}

// Remove the old DOMContentLoaded listener that just clicked tokens. 
// We will rely on startGame being called from the button.
document.addEventListener('DOMContentLoaded', () => {
    loadUserProfile(); // Initialize user profile (avatar and name) from localStorage
    loadLocalPlayersConfig(); // Initialize local player customization mapping
    loadBoardTheme(); // Initialize saved board theme layout
    updateStatsUI(); // Initialize stats from localStorage

    // Check for auto-join room code in URL query string
    const urlParams = new URLSearchParams(window.location.search);
    const roomCode = urlParams.get('room');
    if (roomCode) {
        openMenuSection('online');
        switchOnlineTab('join');
        const roomInput = document.getElementById('room-code-input');
        if (roomInput) roomInput.value = roomCode.toUpperCase();
        showToast("Room code auto-filled from link!", "info");
    }

    // playSound('start'); // Moved to startGame

    // Auto-start music on first user interaction (Launch phase)
    const enableAudio = () => {
        if (!isMusicPlaying) {
            startMusic();
        }
        // Remove listeners after first interaction
        document.removeEventListener('click', enableAudio);
        document.removeEventListener('keydown', enableAudio);
    };

    document.addEventListener('click', enableAudio);
    document.addEventListener('keydown', enableAudio);

    document.querySelectorAll('.token').forEach(t => {
        t.addEventListener('click', (e) => handleTokenClick(e.target));
    });

    // Spacebar to Roll
    // Keyboard Controls
    document.addEventListener('keydown', (e) => {
        if (!gameStarted) return;
        const currentPid = activePlayersList[activePlayerIndex];

        // Spacebar to Roll
        if ((e.code === 'Space' || e.key === ' ') && !e.repeat) {
            e.preventDefault();
            if (turnState.canRoll) {
                handleRoll(currentPid);
            }
        }

        // Arrow Keys to Select Slots
        if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
            e.preventDefault();

            // Get all available (unused) roll indices
            const availableIndices = turnState.rolls.map((_, i) => i)
                .filter(i => !turnState.usedRolls.includes(i));

            if (availableIndices.length === 0) return;

            let currentIndex = -1;
            if (turnState.selectedRollIndex !== null) {
                currentIndex = availableIndices.indexOf(turnState.selectedRollIndex);
            }

            let nextIndex;
            if (e.code === 'ArrowRight') {
                // Determine next value index, loop around if needed for better UX, or just clamp
                // Let's loop for smoother navigation
                if (currentIndex === -1) nextIndex = 0; // Default to first if none selected
                else nextIndex = (currentIndex + 1) % availableIndices.length;
            } else { // Left
                if (currentIndex === -1) nextIndex = availableIndices.length - 1; // Default to last
                else nextIndex = (currentIndex - 1 + availableIndices.length) % availableIndices.length;
            }

            const targetRollIndex = availableIndices[nextIndex];
            const targetValue = turnState.rolls[targetRollIndex];

            selectRollToMove(targetRollIndex, targetValue);
        }
    });

    // --- Handling Loading Screen ---
    const loadingScreen = document.getElementById('loading-screen');
    if (loadingScreen) {
        const minDisplayTime = 2500; // Match animation duration
        const startTime = Date.now();
        let hasFaded = false;

        const removeLoadingScreen = () => {
            if (hasFaded) return;
            
            const elapsedTime = Date.now() - startTime;
            const remainingTime = Math.max(0, minDisplayTime - elapsedTime);

            setTimeout(() => {
                loadingScreen.classList.add('fade-out');
                hasFaded = true;
                setTimeout(() => {
                    loadingScreen.style.display = 'none';
                }, 800); // Match CSS transition
            }, remainingTime);
        };

        // Wait for all assets (images, audio) to load
        if (document.readyState === 'complete') {
            removeLoadingScreen();
        } else {
            window.addEventListener('load', removeLoadingScreen);
        }

        // Safety fallback: Force remove after 6 seconds if something hangs
        setTimeout(removeLoadingScreen, 6000);
    }
});

// ==========================================
// 7. CORE GAME LOGIC (DICE & TURNS)
// ==========================================
function rollSingleDie() {
    return faces[Math.floor(Math.random() * faces.length)];
}

function calculateTotal(d1, d2) {
    if (d1 === 0 && d2 === 0) return 12;
    return d1 + d2;
}

function handleRoll(pid) {
    if (activePlayersList[activePlayerIndex] !== pid) return;
    if (!turnState.canRoll) {
        showToast("Max rolls reached. Please select a roll and move a token.", "warning");
        return;
    }

    if (isOnlineGame) {
        // If it's the other player's turn, only allow roll animations triggered remotely via predetermined values
        if (pid !== myOnlinePid && predeterminedD1 === null) {
            showToast("It is not your turn to roll!", "warning");
            return;
        }
    }

    const d1El = document.getElementById(`${pid}-d1`);
    const d2El = document.getElementById(`${pid}-d2`);

    d1El.classList.add('rolling');
    d2El.classList.add('rolling');
    d1El.style.transform = '';
    d2El.style.transform = '';
    playSound('roll');
    
    // Auto-start music on first interaction if not playing
    if (!isMusicPlaying) {
        startMusic();
    }

    setTimeout(() => {
        d1El.classList.remove('rolling');
        d2El.classList.remove('rolling');

        let d1, d2;
        if (isOnlineGame && predeterminedD1 !== null) {
            d1 = predeterminedD1;
            d2 = predeterminedD2;
            predeterminedD1 = null;
            predeterminedD2 = null;
        } else {
            d1 = rollSingleDie();
            d2 = rollSingleDie();
            if (isOnlineGame) {
                sendOnlineMessage({
                    type: 'ROLL_VALUES',
                    d1: d1,
                    d2: d2
                });
            }
        }
        const total = calculateTotal(d1, d2);

        // Apply 3D rotation based on face landing value
        const cubeRotations = {
            1: 'rotateX(-90deg) rotateY(0deg)',
            2: 'rotateX(0deg) rotateY(-90deg)',
            3: 'rotateX(0deg) rotateY(90deg)',
            0: 'rotateX(90deg) rotateY(0deg)'
        };
        d1El.style.transform = cubeRotations[d1] || 'rotateX(0deg) rotateY(0deg)';
        d2El.style.transform = cubeRotations[d2] || 'rotateX(0deg) rotateY(0deg)';

        turnState.rolls.push(total);
        updateBufferUI(pid);

        const moveCount = turnState.rolls.length;
        const isExtra = extraRolls.includes(total);

        if (moveCount === 5 || !isExtra) {
            turnState.canRoll = false;
            toggleButton(pid, false, "Move Pieces");
        } else {
            toggleButton(pid, true, "Roll Again!");
        }

        updateGameStatus();
        checkTurnComplete(pid); // Check if we are stuck immediately
    }, 500);
}

function updateBufferUI(pid) {
    const bufferContainer = document.getElementById(`${pid}-buffer`);
    const slots = bufferContainer.children;
    const rolls = turnState.rolls;

    for (let i = 0; i < slots.length; i++) {
        slots[i].innerText = "";
        slots[i].className = "slot";
        slots[i].onclick = null;
        slots[i].style.cursor = "default";
        slots[i].style.border = "none";
        slots[i].style.transform = "none";
        slots[i].style.opacity = "1";
    }

    rolls.forEach((val, idx) => {
        if (idx < slots.length) {
            slots[idx].innerText = val;
            slots[idx].classList.add('filled');
            if (extraRolls.includes(val)) slots[idx].classList.add('extra');

            if (!turnState.usedRolls.includes(idx)) {
                slots[idx].style.cursor = "pointer";
                slots[idx].onclick = () => selectRollToMove(idx, val);
                if (turnState.selectedRollIndex === idx) {
                    slots[idx].style.border = "2px solid white";
                    slots[idx].style.transform = "scale(1.1)";
                }
            } else {
                slots[idx].classList.add('used');
                slots[idx].style.opacity = "0.5";
            }
        }
    });
}

function selectRollToMove(rollIndex, rollValue) {
    if (turnState.selectedRollIndex === rollIndex) {
        turnState.selectedRollIndex = null;
        turnState.selectedRollValue = null;
    } else {
        turnState.selectedRollIndex = rollIndex;
        turnState.selectedRollValue = rollValue;
        playSound('select');
    }
    const currentPid = activePlayersList[activePlayerIndex];
    updateBufferUI(currentPid);
    const color = getPColor(currentPid);
    document.querySelectorAll(`.token-${color}`).forEach(t => t.style.boxShadow = turnState.selectedRollIndex !== null ? "0 0 15px white" : "");
    updateGameStatus();
}

let isAnimating = false; // Animation Lock

// ==========================================
// 8. TOKEN MOVEMENT & RULES
// ==========================================
function handleTokenClick(tokenElement) {
    if (isAnimating) return; // Prevent clicks during movement

    const pid = activePlayersList[activePlayerIndex];
    if (isOnlineGame && pid !== myOnlinePid && !isReceivingRemoteMove) {
        showToast("It is not your turn to move pieces!", "warning");
        return;
    }

    if (!tokenElement.classList.contains(`token-${getPColor(pid)}`)) return;
    if (turnState.selectedRollIndex === null) {
        showToast("Please select a dice roll value first!", "warning");
        return;
    }
    const rollVal = turnState.selectedRollValue;
    const rollIdx = turnState.selectedRollIndex;
    const parts = tokenElement.id.split('-');
    const tokenIndex = parseInt(parts[2]) - 1;

    // Validate Move First
    const validation = validateMove(pid, tokenIndex, rollVal);
    if (!validation.valid) {
        showToast(validation.reason, "error");
        return;
    }

    if (isOnlineGame && !isReceivingRemoteMove) {
        sendOnlineMessage({
            type: 'MOVE_TOKEN',
            pid: pid,
            tokenIndex: tokenIndex,
            rollVal: rollVal,
            rollIdx: rollIdx
        });
    }

    executeMove(pid, tokenIndex, rollVal, rollIdx, tokenElement);
}

function validateMove(pid, tokenIndex, steps) {
    return validateMoveState(pid, tokenIndex, steps, tokenPositions, playerStats, isTagTeam);
}

function cutToken(opponentPid, tokenNumber, tokenElement) {
    const tIdx = parseInt(tokenNumber) - 1;
    const currentPos = tokenPositions[opponentPid][tIdx];

    // Logically reset position immediately so game state is correct
    tokenPositions[opponentPid][tIdx] = 0;
    playSound('kill');

    // Find target base slot
    const baseClass = getBaseClass(opponentPid);
    const slots = document.querySelectorAll(`.${baseClass} .token-slot`);
    let targetSlot = null;
    for (let slot of slots) {
        // Check if empty AND not reserved by another incoming token
        if (slot.children.length === 0 && !slot.classList.contains('reserved-slot')) {
            targetSlot = slot;
            slot.classList.add('reserved-slot'); // Mark as taken immediately
            break;
        }
    }

    if (!targetSlot) {
        // Fallback if full logic fails
        return;
    }

    // Build Reverse Path
    let retreatPathIds = [];
    // If at pos X (index X-1), we want to visit path indices X-2 down to 0
    if (currentPos > 0) {
        for (let i = currentPos - 2; i >= 0; i--) {
            if (i < paths[opponentPid].length) {
                retreatPathIds.push(paths[opponentPid][i]);
            }
        }
    }

    // Start Animation
    tokenElement.classList.add('retreating');
    let step = 0;

    function animateRetreat() {
        if (step < retreatPathIds.length) {
            const cellId = retreatPathIds[step];
            const cell = document.getElementById(cellId);
            if (cell) {
                playSound('move'); // Sound for dragging back
                cell.appendChild(tokenElement);
            }
            step++;
            setTimeout(animateRetreat, 50); // Fast 50ms per step
        } else {
            // Final placement
            targetSlot.appendChild(tokenElement);
            targetSlot.classList.remove('reserved-slot'); // Unmark
            tokenElement.classList.remove('retreating');
            tokenElement.classList.remove('victory-active');
        }
    }

    animateRetreat();
}

function executeMove(pid, tokenIndex, steps, rollIdx, tokenElement) {
    isAnimating = true;
    const currentPos = tokenPositions[pid][tokenIndex];
    let newPos = currentPos === 0 ? 1 : currentPos + steps;

    // Calculate path IDs for animation
    let pathIds = [];
    if (currentPos === 0) {
        pathIds.push(paths[pid][0]); // Just the start cell
    } else {
        // Collect IDs from next cell up to destination
        // currentPos corresponds to paths index [currentPos-1] (where we are)
        // We need indices: currentPos, currentPos+1, ... up to newPos-1
        for (let i = currentPos; i < newPos; i++) {
            if (i < paths[pid].length) {
                pathIds.push(paths[pid][i]);
            }
        }
    }

    let stepCount = 0;

    // Recursive animation function
    function animateStep() {
        if (stepCount < pathIds.length) {
            const nextCellId = pathIds[stepCount];
            let cell = document.getElementById(nextCellId);

            // SPECIAL HANDLING: If entering center-home, target specific slot directly
            if (nextCellId === 'center-home') {
                const color = getPColor(pid);
                const slots = document.querySelectorAll(`.hm-c[data-color="${color}"]`);
                for (let s of slots) {
                    if (s.children.length === 0) {
                        cell = s;
                        break;
                    }
                }
            }

            if (cell) {
                 // Determine if this is the final step
                const isFinal = (stepCount === pathIds.length - 1);

                if (currentPos === 0 && stepCount === 0) {
                     playSound('move'); // Enter sound
                } else {
                     playSound('move'); 
                }

                cell.appendChild(tokenElement);

                // Trigger Jump Animation
                tokenElement.classList.remove('jumping');
                void tokenElement.offsetWidth; // Force Reflow
                tokenElement.classList.add('jumping');
            }

            stepCount++;
            setTimeout(animateStep, 300); // 300ms delay between steps
        } else {
            finalizeMove(pid, tokenIndex, newPos, rollIdx, tokenElement);
        }
    }

    animateStep();
}

function finalizeMove(pid, tokenIndex, newPos, rollIdx, tokenElement) {
    const targetCellId = paths[pid][newPos - 1];
    let cutHappened = false;

    // Cutting Logic: Evaluate purely from game state before positions update
    if (!isSafeZone(targetCellId) && targetCellId !== 'center-home') {
        const occupants = getTokensAtCell(targetCellId);
        occupants.forEach(occ => {
            const isTeammate = isTagTeam && areTeammates(pid, occ.pid);
            if (occ.pid !== pid && !isTeammate) {
                const victimEl = typeof document !== 'undefined' ? document.getElementById(occ.tokenId) : null;
                if (victimEl) {
                    cutToken(occ.pid, occ.tokenNumber, victimEl);
                } else {
                    tokenPositions[occ.pid][occ.tokenIndex] = 0;
                }
                cutHappened = true;
            }
        });
    }

    if (cutHappened) {
        playerStats[pid].cuts++;
        // Show Kill Indicator UI
        const indicator = typeof document !== 'undefined' ? document.getElementById(`${pid}-kill`) : null;
        if (indicator) indicator.style.display = "inline";

        // Toast notification after a slight delay
        setTimeout(() => showToast("You cut an opponent! Inner Path Unlocked.", "kill", 4000), 50);
    }

    const targetCell = typeof document !== 'undefined' ? document.getElementById(targetCellId) : null;
    if (targetCell) {

        // ENTRY CHECK: Inner Path (Victory Zone)
        // If target is center-home, verify player has at least 1 kill
        if (targetCellId === 'center-home') {
            playSound('home');
            if (playerStats[pid].cuts === 0) {
                showToast("You need at least one kill to enter the Home!", "error");
                // Revert move logic would go here, but validation usually catches this.
                // Since this is finalizeMove, we assume validation passed.
                // However, double-check logic:
            }

            // Victory Logic: Place in specific 5x5 Grid Slot
            const color = getPColor(pid); // 'green', 'blue', 'yellow', 'red'
            
            // Check if already placed in valid slot (by animation)
            let alreadyPlaced = false;
            if (tokenElement.parentElement && 
                tokenElement.parentElement.classList.contains('hm-c') && 
                tokenElement.parentElement.dataset.color === color) {
                alreadyPlaced = true;
            }

            if (!alreadyPlaced) {
                // Find all empty slots for this color
                const slots = document.querySelectorAll(`.hm-c[data-color="${color}"]`);
                let placed = false;

                for (let slot of slots) {
                    if (slot.children.length === 0) {
                        slot.appendChild(tokenElement);
                        placed = true;
                        break;
                    }
                }

                if (!placed) {
                    // Formatting fallback if all slots full (unlikely in normal game flow)
                    targetCell.appendChild(tokenElement);
                }
            }
        } else {
            targetCell.appendChild(tokenElement);
            // Check if landed on safe zone for sound
            if (isSafeZone(targetCellId)) {
                playSound('safe');
            }
        }


        tokenPositions[pid][tokenIndex] = newPos;

        // Check for Victory Line Entry
        const innerThreshold = paths[pid].length - 7;
        if (newPos > innerThreshold) {
            tokenElement.classList.add('victory-active');
        }

        // Check Win Condition
        if (isTagTeam) {
            if (checkTagTeamWin(pid)) {
                return; // Win modal handled inside helper
            }
        } else {
            let finishedTokens = 0;
            for (let i = 0; i < 4; i++) {
                const pos = tokenPositions[pid][i];
                if (pos > 0 && paths[pid][pos - 1] === 'center-home') {
                    finishedTokens++;
                }
            }
            if (finishedTokens === 4) {
                setTimeout(() => { showWinnerModal(pid); }, 500);
                return;
            }
        }

        turnState.usedRolls.push(rollIdx);
        turnState.selectedRollIndex = null;
        turnState.selectedRollValue = null;

        updateBufferUI(pid);
        updateGameStatus();
        checkTurnComplete(pid);
    }
    isAnimating = false; // Unlock
    // Reset remote move flag here — AFTER the full animation lifecycle completes
    if (isReceivingRemoteMove) {
        isReceivingRemoteMove = false;
    }
}

function checkTurnComplete(pid) {
    if (turnState.canRoll) return; // Still rolling

    // All rolls used?
    if (turnState.usedRolls.length === turnState.rolls.length) {
        finishTurn();
        return;
    }

    // Check if any valid moves exist for remaining rolls
    const unusedIndices = turnState.rolls.map((v, i) => i).filter(i => !turnState.usedRolls.includes(i));
    let canMove = false;
    for (let idx of unusedIndices) {
        const val = turnState.rolls[idx];
        for (let tIdx = 0; tIdx < 4; tIdx++) {
            if (validateMove(pid, tIdx, val).valid) {
                canMove = true;
                break;
            }
        }
        if (canMove) break;
    }

    if (!canMove) {
        setTimeout(endTurn, 1000);
    }
}

function finishTurn() {
    document.querySelectorAll('.token').forEach(t => t.style.boxShadow = "");
    setTimeout(() => {
        endTurn();
    }, 1000);
}

function isSafeZone(cellId) {
    if (!cellId) return false;
    // O(1) constant-time pure data structure lookup (no DOM query)
    return SAFE_ZONE_CELLS.has(cellId);
}





function endTurn() {
    const currentPid = activePlayersList[activePlayerIndex];
    toggleButton(currentPid, false, "Wait");
    document.getElementById(`${currentPid}-card`).classList.remove('active-turn');

    turnState.rolls = [];
    turnState.canRoll = true;
    turnState.usedRolls = [];
    turnState.selectedRollIndex = null;

    activePlayerIndex = (activePlayerIndex + 1) % activePlayersList.length;
    const nextPid = activePlayersList[activePlayerIndex];
    updateGameStatus();

    document.getElementById(`${nextPid}-card`).classList.add('active-turn');
    toggleButton(nextPid, true, "Roll");

    const d1El = document.getElementById(`${nextPid}-d1`);
    const d2El = document.getElementById(`${nextPid}-d2`);
    if (d1El) d1El.style.transform = 'rotateX(0deg) rotateY(0deg)';
    if (d2El) d2El.style.transform = 'rotateX(0deg) rotateY(0deg)';
    const bufferContainer = document.getElementById(`${nextPid}-buffer`);
    for (let slot of bufferContainer.children) {
        slot.innerText = ""; slot.className = "slot";
        slot.style.border = "none";
    }
    document.querySelectorAll('.token').forEach(t => t.style.boxShadow = "");

    // Trigger AI if applicable
    if (aiPlayers.includes(nextPid)) {
        playComputerTurn(nextPid);
    }
}

// Helper: Check Victory for Tag Team (8 Tokens total)
function checkTagTeamWin(currentPid) {
    let partnerPid;
    let teamName;
    
    if (currentPid === 'p1' || currentPid === 'p3') {
        partnerPid = (currentPid === 'p1') ? 'p3' : 'p1';
        teamName = "TEAM 1 (Green & Yellow)";
    } else {
        partnerPid = (currentPid === 'p2') ? 'p4' : 'p2';
        teamName = "TEAM 2 (Blue & Red)";
    }

    let myFinished = 0;
    for (let i = 0; i < 4; i++) {
        const pos = tokenPositions[currentPid][i];
        if (pos > 0 && paths[currentPid][pos - 1] === 'center-home') myFinished++;
    }

    let partnerFinished = 0;
    for (let i = 0; i < 4; i++) {
        const pos = tokenPositions[partnerPid][i];
        if (pos > 0 && paths[partnerPid][pos - 1] === 'center-home') partnerFinished++;
    }

    if (myFinished === 4 && partnerFinished === 4) {
        setTimeout(() => {
            // Custom Winner Display for Team
            const modal = document.getElementById('winner-modal');
            document.getElementById('winner-title').innerText = "Team Victory!";
            document.getElementById('winner-name').innerText = teamName;
            document.getElementById('winner-avatar').innerHTML = '<i class="fa-solid fa-users"></i>';
            modal.style.display = 'flex';
            playSound('home');
        }, 500);

        // Record stats based on whether Team 1 (Green & Yellow) won (which includes P1)
        if (currentPid === 'p1' || currentPid === 'p3') {
            recordMatchResult(true);
        } else {
            recordMatchResult(false);
        }
        return true;
    }
    return false;
}

function toggleButton(pid, enabled, text) {
    const btn = document.getElementById(`${pid}-btn`);
    if (btn) {
        btn.innerText = text;
        if (isOnlineGame) {
            btn.disabled = !(enabled && pid === myOnlinePid);
        } else {
            btn.disabled = !enabled;
        }
        if (enabled && (!isOnlineGame || pid === myOnlinePid)) btn.classList.add('pulse');
        else btn.classList.remove('pulse');
    }
}

// ==========================================
// 8. ONLINE MULTIPLAYER (PEERJS REAL-TIME)
// ==========================================
let onlinePlayerCount = 2;

window.switchOnlineTab = function(tab) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`tab-${tab}`).classList.add('active');

    if (tab === 'create') {
        document.getElementById('online-create-section').style.display = 'flex';
        document.getElementById('online-join-section').style.display = 'none';
        document.getElementById('online-lobby').style.display = 'none';
    } else {
        document.getElementById('online-create-section').style.display = 'none';
        document.getElementById('online-join-section').style.display = 'flex';
        document.getElementById('online-lobby').style.display = 'none';
    }
}

window.selectOnlinePlayerCount = function(count, btn) {
    onlinePlayerCount = count;
    document.querySelectorAll('.local-player-options button').forEach(b => b.classList.remove('selected-p-count'));
    if(btn) btn.classList.add('selected-p-count');
}

function updateLobbyPlayersList() {
    const listContainer = document.getElementById('connected-players-list');
    if (!listContainer) return;
    
    let html = '';
    const pids = ['p1', 'p2', 'p3', 'p4'];
    pids.forEach(pid => {
        if (onlinePlayers[pid]) {
            const isMe = (pid === myOnlinePid);
            const role = (pid === 'p1') ? 'Host' : 'Player';
            const color = pid === 'p1' ? '#00ff6a' : pid === 'p2' ? '#60a5fa' : pid === 'p3' ? '#f1c40f' : '#ef4444';
            html += `<div style="color:${color}; margin-top:5px; font-weight:600;"><i class="fa-solid fa-user"></i> ${onlinePlayers[pid].username} (${isMe ? 'You' : role})</div>`;
        }
    });
    listContainer.innerHTML = html;
}

function getNextAvailablePid() {
    const pids = ['p2', 'p3', 'p4'];
    for (let p of pids) {
        if (!onlinePlayers[p]) return p;
    }
    return null;
}

function broadcastToClients(msg) {
    onlineConns.forEach(client => {
        if (client.conn.open) {
            client.conn.send(msg);
        }
    });
}

function broadcastToClientsExcluding(excludePid, msg) {
    onlineConns.forEach(client => {
        if (client.pid !== excludePid && client.conn.open) {
            client.conn.send(msg);
        }
    });
}

function handleGameAction(data, senderPid) {
    if (data.type === 'ROLL_VALUES') {
        broadcastToClientsExcluding(senderPid, data);
        predeterminedD1 = data.d1;
        predeterminedD2 = data.d2;
        handleRoll(senderPid);
    } else if (data.type === 'MOVE_TOKEN') {
        broadcastToClientsExcluding(senderPid, data);
        isReceivingRemoteMove = true;
        selectRollToMove(data.rollIdx, data.rollVal);
        const token = document.getElementById(`t-${senderPid}-${data.tokenIndex + 1}`);
        handleTokenClick(token);
    } else if (data.type === 'PROFILE_UPDATED') {
        onlinePlayers[senderPid].username = data.username;
        onlinePlayers[senderPid].avatarSeed = data.avatarSeed;
        broadcastToClients({
            type: 'UPDATE_PLAYERS',
            onlinePlayers: onlinePlayers
        });
        updateUserProfileUI();
        showToast(`${data.username} updated their profile!`, "info");
    }
}

function setupHostConnection(connection) {
    connection.on('data', (data) => {
        console.log("Host Received Data:", data);
        if (data.type === 'JOIN_REQUEST') {
            const assignedPid = getNextAvailablePid();
            if (!assignedPid) {
                connection.send({ type: 'JOIN_REJECT', reason: 'Lobby is full.' });
                setTimeout(() => connection.close(), 500);
                return;
            }

            connection.pid = assignedPid;
            onlineConns.push({ conn: connection, pid: assignedPid });
            onlinePlayers[assignedPid] = { username: data.username, avatarSeed: data.avatarSeed };

            connection.send({
                type: 'JOIN_RESPONSE',
                assignedPid: assignedPid,
                onlinePlayers: onlinePlayers
            });

            broadcastToClients({
                type: 'UPDATE_PLAYERS',
                onlinePlayers: onlinePlayers
            });

            updateLobbyPlayersList();
            showToast(`${data.username} joined!`, "success");

            // Enable start game for host
            const startBtn = document.getElementById('btn-start-online');
            startBtn.style.opacity = '1';
            startBtn.style.cursor = 'pointer';
            startBtn.disabled = false;
            startBtn.onclick = () => {
                const playerCount = Object.keys(onlinePlayers).length;
                broadcastToClients({
                    type: 'START_GAME',
                    playerCount: playerCount,
                    onlinePlayers: onlinePlayers
                });
                startGame(playerCount, false, false);
            };
        } else {
            handleGameAction(data, connection.pid);
        }
    });

    connection.on('close', () => {
        const clientPid = connection.pid;
        if (clientPid) {
            showToast(`${onlinePlayers[clientPid]?.username || clientPid} disconnected.`, "warning");
            delete onlinePlayers[clientPid];
            onlineConns = onlineConns.filter(c => c.pid !== clientPid);
            
            broadcastToClients({
                type: 'UPDATE_PLAYERS',
                onlinePlayers: onlinePlayers
            });
            updateLobbyPlayersList();
            
            if (gameStarted) {
                showToast("A player left. Ending match...", "error");
                setTimeout(() => { window.location.reload(); }, 3000);
            }
        }
    });
}

function setupClientConnectionListeners() {
    conn.on('data', (data) => {
        console.log("Client Received Data:", data);
        if (data.type === 'JOIN_RESPONSE') {
            myOnlinePid = data.assignedPid;
            onlinePlayers = data.onlinePlayers;
            document.getElementById('connection-status').innerText = `Connected! Waiting for host to start...`;
            updateLobbyPlayersList();
            updateUserProfileUI();
            showToast(`Joined as ${myOnlinePid.toUpperCase()}`, "success");
        } else if (data.type === 'UPDATE_PLAYERS') {
            onlinePlayers = data.onlinePlayers;
            updateLobbyPlayersList();
            updateUserProfileUI();
        } else if (data.type === 'START_GAME') {
            if (data.onlinePlayers) onlinePlayers = data.onlinePlayers;
            startGame(data.playerCount, false, false);
        } else if (data.type === 'ROLL_VALUES') {
            predeterminedD1 = data.d1;
            predeterminedD2 = data.d2;
            handleRoll(data.pid);
        } else if (data.type === 'MOVE_TOKEN') {
            isReceivingRemoteMove = true;
            selectRollToMove(data.rollIdx, data.rollVal);
            const token = document.getElementById(`t-${data.pid}-${data.tokenIndex + 1}`);
            handleTokenClick(token);
        } else if (data.type === 'JOIN_REJECT') {
            showToast("Lobby is full. Cannot join.", "error");
            document.getElementById('connection-status').innerText = "Join rejected: Lobby full.";
        }
    });

    conn.on('close', () => {
        showToast("Disconnected from host. Ending match...", "warning");
        setTimeout(() => { returnToMainMenu(); }, 2000);
    });

    conn.on('error', (err) => {
        console.error("Connection error:", err);
        showToast("Connection error. Returning to menu...", "error");
        setTimeout(() => { returnToMainMenu(); }, 2000);
    });
}

function sendOnlineMessage(msg) {
    if (myOnlinePid === 'p1') {
        broadcastToClients(msg);
    } else {
        if (conn && conn.open) {
            conn.send(msg);
        }
    }
}

window.generateRoom = function() {
    const name = userProfile.username;
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    document.getElementById('display-room-code').innerText = code;
    
    document.getElementById('online-create-section').style.display = 'none';
    document.getElementById('online-lobby').style.display = 'flex';
    document.querySelector('.online-tabs').style.display = 'none';
    document.getElementById('connected-players-list').innerHTML = `
        <div style="color:#00ff6a; font-weight:600;"><i class="fa-solid fa-user"></i> ${name} (You)</div>
        <div id="connection-status" style="margin-top:10px; font-style:italic; color:#94a3b8;">Creating server room...</div>
    `;

    try {
        peer = new Peer('THAYAM-' + code);
        
        peer.on('open', (id) => {
            document.getElementById('connection-status').innerText = "Waiting for players to join...";
            isOnlineGame = true;
            myOnlinePid = 'p1'; // Host controls Green
            onlineConns = [];
            onlinePlayers = {
                p1: { username: userProfile.username, avatarSeed: userProfile.avatarSeed }
            };
            updateLobbyPlayersList();
        });

        peer.on('error', (err) => {
            console.error(err);
            showToast("Failed to initialize lobby on the matchmaking server.", "error");
            document.getElementById('connection-status').innerText = "Matchmaking server error.";
        });

        peer.on('connection', (connection) => {
            setupHostConnection(connection);
        });
    } catch (e) {
        showToast("Lobby creation error: " + e.message, "error");
    }
}

window.joinRoom = function() {
    const name = userProfile.username;
    const code = document.getElementById('room-code-input').value.trim().toUpperCase();
    if (code.length !== 4) { showToast("Invalid Room Code (must be 4 characters)!", "error"); return; }

    document.getElementById('display-room-code').innerText = code;
    
    document.getElementById('online-join-section').style.display = 'none';
    document.getElementById('online-lobby').style.display = 'flex';
    document.querySelector('.online-tabs').style.display = 'none';
    document.getElementById('connected-players-list').innerHTML = `
        <div style="color:#00ff6a; font-weight:600;"><i class="fa-solid fa-user"></i> ${name} (You)</div>
        <div id="connection-status" style="margin-top:10px; font-style:italic; color:#94a3b8;">Connecting to Host...</div>
    `;

    try {
        peer = new Peer();
        
        peer.on('open', () => {
            conn = peer.connect('THAYAM-' + code);
            
            conn.on('open', () => {
                isOnlineGame = true;
                document.getElementById('connection-status').innerText = "Connected! Sending join request...";
                sendOnlineMessage({
                    type: 'JOIN_REQUEST',
                    username: userProfile.username,
                    avatarSeed: userProfile.avatarSeed
                });
            });

            setupClientConnectionListeners();
        });

        peer.on('error', (err) => {
            console.error(err);
            showToast("Failed to connect to matchmaking server.", "error");
            document.getElementById('connection-status').innerText = "Matchmaking server error.";
        });
    } catch (e) {
        showToast("Connection error: " + e.message, "error");
    }
}

window.copyRoomLink = function() {
    const code = document.getElementById('display-room-code').innerText;
    // Copy the local URL with query string for simple auto-join if they paste it
    const link = `${window.location.origin}${window.location.pathname}?room=${code}`;
    navigator.clipboard.writeText(link).then(() => {
        showToast("Lobby link copied to clipboard!", "success");
    });
}

function returnToMainMenu() {
    gameStarted = false;
    isVsComputer = false;
    isTagTeam = false;
    isAIActing = false;

    // Disconnect peer if in online mode
    if (isOnlineGame) {
        if (conn) {
            try { conn.close(); } catch (e) {}
            conn = null;
        }
        if (peer) {
            try { peer.destroy(); } catch (e) {}
            peer = null;
        }
        isOnlineGame = false;
        myOnlinePid = null;
        onlineConns = [];
        onlinePlayers = {};
    }

    // Stop all audio
    stopMusic();

    // 1. Reset Board & Token Data
    ['p1', 'p2', 'p3', 'p4'].forEach(pid => {
        tokenPositions[pid] = [0, 0, 0, 0];
        playerStats[pid].cuts = 0;

        // Reset Tokens to Base
        const baseClass = getBaseClass(pid);
        const base = document.querySelector(`.${baseClass}`);

        for (let i = 1; i <= 4; i++) {
            const token = document.getElementById(`t-${pid}-${i}`);
            if (token) {
                token.classList.remove('victory-active', 'jumping', 'retreating');
                token.style.display = 'block';
                token.style.boxShadow = '';
                if (token.parentElement) token.parentElement.removeChild(token);
                if (base && base.children[i - 1]) {
                    base.children[i - 1].appendChild(token);
                }
            }
        }

        // Reset UI indicators
        const killInd = document.getElementById(`${pid}-kill`);
        if (killInd) killInd.style.display = 'none';

        const d1 = document.getElementById(`${pid}-d1`);
        const d2 = document.getElementById(`${pid}-d2`);
        if (d1) d1.style.transform = 'rotateX(0deg) rotateY(0deg)';
        if (d2) d2.style.transform = 'rotateX(0deg) rotateY(0deg)';

        // Reset Buffer
        const bufferContainer = document.getElementById(`${pid}-buffer`);
        if (bufferContainer) {
            for (let slot of bufferContainer.children) {
                slot.innerText = '';
                slot.className = 'slot';
                slot.style.border = 'none';
            }
        }
        toggleButton(pid, false, 'Wait');
    });

    // 2. Reset Turn State
    turnState = { rolls: [], canRoll: true, usedRolls: [], selectedRollIndex: null, selectedRollValue: null };
    activePlayerIndex = 0;

    // 3. UI Element Visibility
    const gameWrapper = document.getElementById('game-wrapper');
    if (gameWrapper) gameWrapper.style.display = 'none';

    const winnerModal = document.getElementById('winner-modal');
    if (winnerModal) winnerModal.style.display = 'none';

    const settingsModal = document.getElementById('settings-modal');
    if (settingsModal) settingsModal.style.display = 'none';

    const rulesModal = document.getElementById('rules-modal');
    if (rulesModal) rulesModal.style.display = 'none';

    const customInputModal = document.getElementById('custom-input-modal');
    if (customInputModal) customInputModal.style.display = 'none';

    // Ensure loading screen is hidden and never shown
    const loadingScreen = document.getElementById('loading-screen');
    if (loadingScreen) {
        loadingScreen.classList.add('fade-out');
        loadingScreen.style.display = 'none';
    }

    // Show Main Menu Modal
    const menuModal = document.getElementById('player-selection-modal');
    if (menuModal) menuModal.style.display = 'flex';

    // Reset right panel to welcome placeholder
    openMenuSection('default');

    // Update exit button visibility
    const exitBtn = document.getElementById('exit-btn');
    if (exitBtn) exitBtn.style.display = 'none';

    // Update URL if room query param was there
    if (window.history && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
    }
}

window.returnToMainMenu = returnToMainMenu;
window.goToMainMenu = returnToMainMenu;

window.confirmExit = function() {
    if (gameStarted) {
        if (confirm("Are you sure you want to exit the game? Current progress will be lost.")) {
            returnToMainMenu();
        }
    } else {
        const editView = document.getElementById('local-lobby-edit');
        if (editView && editView.style.display === 'flex') {
            toggleLocalEditPlayers(false);
            return;
        }
        openMenuSection('default');
    }
};

window.addEventListener('popstate', (e) => {
    if (gameStarted) {
        if (confirm("Are you sure you want to exit the game? Current progress will be lost.")) {
            returnToMainMenu();
        } else {
            if (window.history && window.history.pushState) {
                history.pushState({ inGame: true }, '');
            }
        }
    } else {
        const editView = document.getElementById('local-lobby-edit');
        if (editView && editView.style.display === 'flex') {
            toggleLocalEditPlayers(false);
            return;
        }
        const placeholder = document.getElementById('menu-placeholder');
        if (placeholder && placeholder.style.display !== 'flex') {
            openMenuSection('default');
        }
    }
});

function getPlayerName(pid) {
    if (isOnlineGame) {
        if (onlinePlayers[pid]) return onlinePlayers[pid].username;
    } else {
        if (pid === 'p1') return localPlayersConfig.p1.username;
        if (pid === 'p2') return localPlayersConfig.p2.username;
        if (pid === 'p3') {
            if (isVsComputer && aiPlayers.includes('p3')) return `Thayam AI (${aiDifficulty.toUpperCase()})`;
            return localPlayersConfig.p3.username;
        }
        if (pid === 'p4') return localPlayersConfig.p4.username;
    }
    return pid === 'p1' ? "Green Player" : pid === 'p2' ? "Blue Player" : pid === 'p3' ? "Yellow Player" : "Red Player";
}


// ==========================================
// 11. LEFT PROFILE SYSTEM
// ==========================================
function toggleProfile() {
    const profileContainer = document.getElementById('left-profile-container');
    const toggleBtn = document.getElementById('profile-toggle-btn');

    if (profileContainer.classList.contains('active')) {
        profileContainer.classList.remove('active');
        toggleBtn.style.display = 'block';
    } else {
        profileContainer.classList.add('active');
        toggleBtn.style.display = 'none';
        
        // Reset to main view on open
        showProfileSection('main');
    }
}

function showProfileSection(section) {
    // Hide all sections
    const sections = document.querySelectorAll('.profile-view-section');
    sections.forEach(s => s.style.display = 'none');

    // Show selected
    const target = document.getElementById(`profile-view-${section}`);
    if (target) target.style.display = 'flex';
}

function loadUserProfile() {
    const data = localStorage.getItem('thayam_user_profile');
    if (data) {
        try {
            userProfile = JSON.parse(data);
        } catch (e) {
            console.error("Error parsing user profile:", e);
        }
    }
    updateUserProfileUI();
}

function updateUserProfileUI() {
    const avatarUrl = `https://api.dicebear.com/7.x/adventurer/svg?seed=${userProfile.avatarSeed}`;
    
    // Update Profile Panel
    const mainImg = document.getElementById('main-avatar-img');
    const miniImg = document.getElementById('mini-avatar-img');
    const usernameEl = document.getElementById('profile-username');
    
    if (mainImg) mainImg.src = avatarUrl;
    if (miniImg) miniImg.src = avatarUrl;
    if (usernameEl) usernameEl.innerText = userProfile.username;
    
    // Update PVC menu names
    const pvcName = document.getElementById('pvc-player-name');
    if (pvcName) pvcName.innerText = userProfile.username;
    
    // Update Game Board Cards dynamically based on active mode
    if (isOnlineGame) {
        // Update all 4 player cards (p1, p2, p3, p4) dynamically based on onlinePlayers
        const pids = ['p1', 'p2', 'p3', 'p4'];
        pids.forEach(pid => {
            const nameEl = document.getElementById(`${pid}-name-display`);
            const avatarEl = document.getElementById(`${pid}-avatar-display`);
            if (onlinePlayers[pid]) {
                if (nameEl) nameEl.innerText = onlinePlayers[pid].username;
                if (avatarEl) {
                    const pUrl = `https://api.dicebear.com/7.x/adventurer/svg?seed=${onlinePlayers[pid].avatarSeed}`;
                    avatarEl.innerHTML = `<img src="${pUrl}">`;
                    avatarEl.style.background = 'transparent';
                }
            }
        });
    } else {
        // Local / VS Computer: P1 is You
        const p1Name = document.getElementById('p1-name-display');
        const p1Avatar = document.getElementById('p1-avatar-display');
        if (p1Name) p1Name.innerText = localPlayersConfig.p1.username;
        if (p1Avatar) {
            const p1Url = `https://api.dicebear.com/7.x/adventurer/svg?seed=${localPlayersConfig.p1.avatarSeed}`;
            p1Avatar.innerHTML = `<img src="${p1Url}">`;
            p1Avatar.style.background = 'transparent';
        }
        
        // P2 (Blue)
        const p2Name = document.getElementById('p2-name-display');
        const p2Avatar = document.getElementById('p2-avatar-display');
        if (p2Name) p2Name.innerText = localPlayersConfig.p2.username;
        if (p2Avatar) {
            const p2Url = `https://api.dicebear.com/7.x/adventurer/svg?seed=${localPlayersConfig.p2.avatarSeed}`;
            p2Avatar.innerHTML = `<img src="${p2Url}">`;
            p2Avatar.style.background = 'transparent';
        }
        
        // P3 (Yellow) - check if AI is active
        const p3Name = document.getElementById('p3-name-display');
        const p3Avatar = document.getElementById('p3-avatar-display');
        if (isVsComputer && aiPlayers.includes('p3')) {
            if (p3Name) p3Name.innerText = `Thayam AI (${aiDifficulty.toUpperCase()})`;
            if (p3Avatar) {
                const aiAvatarUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=AI-${aiDifficulty}`;
                p3Avatar.innerHTML = `<img src="${aiAvatarUrl}">`;
                p3Avatar.style.background = 'transparent';
            }
        } else {
            if (p3Name) p3Name.innerText = localPlayersConfig.p3.username;
            if (p3Avatar) {
                const p3Url = `https://api.dicebear.com/7.x/adventurer/svg?seed=${localPlayersConfig.p3.avatarSeed}`;
                p3Avatar.innerHTML = `<img src="${p3Url}">`;
                p3Avatar.style.background = 'transparent';
            }
        }
        
        // P4 (Red)
        const p4Name = document.getElementById('p4-name-display');
        const p4Avatar = document.getElementById('p4-avatar-display');
        if (p4Name) p4Name.innerText = localPlayersConfig.p4.username;
        if (p4Avatar) {
            const p4Url = `https://api.dicebear.com/7.x/adventurer/svg?seed=${localPlayersConfig.p4.avatarSeed}`;
            p4Avatar.innerHTML = `<img src="${p4Url}">`;
            p4Avatar.style.background = 'transparent';
        }
    }
    
    // Sync to input field on customize section
    const nameInput = document.getElementById('customize-username-input');
    if (nameInput) nameInput.value = userProfile.username;
    
    // Highlight the selected avatar option
    document.querySelectorAll('.avatar-option').forEach(opt => {
        const seedAttr = opt.getAttribute('data-seed');
        if (seedAttr === userProfile.avatarSeed) {
            opt.classList.add('selected-avatar');
        } else {
            opt.classList.remove('selected-avatar');
        }
    });
}

function changeAvatar(seed) {
    userProfile.avatarSeed = seed;
    // Highlight UI immediately
    document.querySelectorAll('.avatar-option').forEach(opt => {
        const seedAttr = opt.getAttribute('data-seed');
        if (seedAttr === seed) {
            opt.classList.add('selected-avatar');
        } else {
            opt.classList.remove('selected-avatar');
        }
    });
}

function saveProfileCustomization() {
    const nameInput = document.getElementById('customize-username-input');
    if (nameInput) {
        const val = nameInput.value.trim();
        if (val) {
            userProfile.username = val;
        } else {
            showToast("Username cannot be empty!", "error");
            return;
        }
    }
    
    localStorage.setItem('thayam_user_profile', JSON.stringify(userProfile));
    updateUserProfileUI();

    if (isOnlineGame) {
        if (myOnlinePid === 'p1') {
            onlinePlayers.p1.username = userProfile.username;
            onlinePlayers.p1.avatarSeed = userProfile.avatarSeed;
            broadcastToClients({
                type: 'UPDATE_PLAYERS',
                onlinePlayers: onlinePlayers
            });
            updateUserProfileUI();
        } else {
            sendOnlineMessage({
                type: 'PROFILE_UPDATED',
                username: userProfile.username,
                avatarSeed: userProfile.avatarSeed
            });
        }
    }

    showToast("Profile updated successfully!", "success");
    showProfileSection('main');
}

window.changeAvatar = changeAvatar;
window.saveProfileCustomization = saveProfileCustomization;

// --- Local Multiplayer Edit System ---
function loadLocalPlayersConfig() {
    // P1 matches main user profile
    localPlayersConfig.p1.username = userProfile.username;
    localPlayersConfig.p1.avatarSeed = userProfile.avatarSeed;
    
    const saved = localStorage.getItem('thayam_local_players_config');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (parsed.p2) localPlayersConfig.p2 = parsed.p2;
            if (parsed.p3) localPlayersConfig.p3 = parsed.p3;
            if (parsed.p4) localPlayersConfig.p4 = parsed.p4;
        } catch (e) {
            console.error("Error parsing local players config:", e);
        }
    }
}

function toggleLocalEditPlayers(show) {
    const mainView = document.getElementById('local-lobby-main');
    const editView = document.getElementById('local-lobby-edit');
    if (!mainView || !editView) return;

    if (show) {
        // Sync values to inputs
        loadLocalPlayersConfig();
        
        document.getElementById('local-name-input-p1').value = localPlayersConfig.p1.username;
        document.getElementById('local-name-input-p2').value = localPlayersConfig.p2.username;
        document.getElementById('local-name-input-p3').value = localPlayersConfig.p3.username;
        document.getElementById('local-name-input-p4').value = localPlayersConfig.p4.username;
        
        updateLocalEditAvatar('p1');
        updateLocalEditAvatar('p2');
        updateLocalEditAvatar('p3');
        updateLocalEditAvatar('p4');

        mainView.style.display = 'none';
        editView.style.display = 'flex';
    } else {
        mainView.style.display = 'flex';
        editView.style.display = 'none';
    }
}

function updateLocalEditAvatar(pid) {
    const container = document.getElementById(`local-edit-avatar-${pid}`);
    if (container) {
        const seed = localPlayersConfig[pid].avatarSeed;
        container.innerHTML = `<img src="https://api.dicebear.com/7.x/adventurer/svg?seed=${seed}" style="width:100%; height:100%; border-radius:50%;">`;
    }
}

function saveLocalPlayersCustomization() {
    const p1Val = document.getElementById('local-name-input-p1').value.trim();
    const p2Val = document.getElementById('local-name-input-p2').value.trim();
    const p3Val = document.getElementById('local-name-input-p3').value.trim();
    const p4Val = document.getElementById('local-name-input-p4').value.trim();
    
    if (p1Val) {
        localPlayersConfig.p1.username = p1Val;
        // Also sync P1 back to user profile (as Player 1 represents the user)
        userProfile.username = p1Val;
        userProfile.avatarSeed = localPlayersConfig.p1.avatarSeed;
        localStorage.setItem('thayam_user_profile', JSON.stringify(userProfile));
    }
    if (p2Val) localPlayersConfig.p2.username = p2Val;
    if (p3Val) localPlayersConfig.p3.username = p3Val;
    if (p4Val) localPlayersConfig.p4.username = p4Val;
    
    localStorage.setItem('thayam_local_players_config', JSON.stringify(localPlayersConfig));
    updateUserProfileUI();
    
    showToast("Local players saved successfully!", "success");
    toggleLocalEditPlayers(false);
}

// Bind to window for HTML actions
window.toggleLocalEditPlayers = toggleLocalEditPlayers;
window.saveLocalPlayersCustomization = saveLocalPlayersCustomization;
window.loadLocalPlayersConfig = loadLocalPlayersConfig;
window.updateLocalEditAvatar = updateLocalEditAvatar;

// --- Board Theme System ---
let activeBoardTheme = 'default';

function loadBoardTheme() {
    const saved = localStorage.getItem('thayam_board_theme');
    if (saved) {
        activeBoardTheme = saved;
    }
    applyBoardTheme(activeBoardTheme);
}

function applyBoardTheme(theme) {
    const board = document.getElementById('game-board');
    if (!board) return;

    board.classList.remove('theme-default', 'theme-cyberpunk', 'theme-wood', 'theme-sapphire');
    board.classList.add(`theme-${theme}`);
    
    // Sync settings modal buttons selected class
    const buttons = document.querySelectorAll('#settings-modal .difficulty-btn');
    buttons.forEach(btn => {
        const onclickAttr = btn.getAttribute('onclick') || '';
        if (onclickAttr.includes(`'${theme}'`)) {
            btn.classList.add('selected-difficulty');
        } else {
            btn.classList.remove('selected-difficulty');
        }
    });
}

function setBoardTheme(theme, btn) {
    activeBoardTheme = theme;
    localStorage.setItem('thayam_board_theme', theme);
    applyBoardTheme(theme);
    showToast(`Board theme changed to ${theme.toUpperCase()}!`, "success");
}

window.setBoardTheme = setBoardTheme;
window.loadBoardTheme = loadBoardTheme;
window.applyBoardTheme = applyBoardTheme;

// --- Custom Prompts Modal System ---
function showCustomPrompt(title, defaultValue, callback) {
    const modal = document.getElementById('custom-input-modal');
    const titleEl = document.getElementById('custom-input-title');
    const inputEl = document.getElementById('custom-input-field');
    const submitBtn = document.getElementById('btn-custom-input-submit');
    const cancelBtn = document.getElementById('btn-custom-input-cancel');

    if (!modal || !titleEl || !inputEl || !submitBtn || !cancelBtn) return;

    titleEl.innerText = title;
    inputEl.value = defaultValue || '';
    modal.style.display = 'flex';
    inputEl.focus();

    // Clean up previous listeners by cloning
    const newSubmitBtn = submitBtn.cloneNode(true);
    const newCancelBtn = cancelBtn.cloneNode(true);
    submitBtn.parentNode.replaceChild(newSubmitBtn, submitBtn);
    cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);

    const closeModal = () => {
        modal.style.display = 'none';
    };

    newSubmitBtn.onclick = () => {
        const val = inputEl.value.trim();
        closeModal();
        callback(val);
    };

    newCancelBtn.onclick = () => {
        closeModal();
        callback(null);
    };

    // Support Enter key press
    inputEl.onkeypress = (e) => {
        if (e.key === 'Enter') {
            newSubmitBtn.click();
        }
    };
}

window.showCustomPrompt = showCustomPrompt;

// ==========================================
// 12. HEADLESS THAYAM ENGINE & EXPORTS
// ==========================================
const ThayamEngine = {
    SAFE_ZONE_CELLS,
    BOARD_ARMS,
    CELL_ATTRIBUTES,
    paths,
    isSafeZone,
    getCellMetadata,
    getTokensAtCell,
    calculateTotal,
    validateMove: validateMoveState,
    simulateMove: simulateMoveState,
    areTeammates
};

if (typeof window !== 'undefined') {
    window.ThayamEngine = ThayamEngine;
    window.SAFE_ZONE_CELLS = SAFE_ZONE_CELLS;
    window.BOARD_ARMS = BOARD_ARMS;
    window.CELL_ATTRIBUTES = CELL_ATTRIBUTES;
    window.getTokensAtCell = getTokensAtCell;
    window.validateMoveState = validateMoveState;
    window.simulateMoveState = simulateMoveState;
    window.getCellMetadata = getCellMetadata;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = ThayamEngine;
}