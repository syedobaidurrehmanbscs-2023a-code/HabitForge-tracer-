(function () {
    const database = window.DatabasePersistencePipeline || window.StorageEngine;
    const state = {
        telemetry: [],
        historyMap: {},
        shieldTokens: 3,
        xp: 0,
        level: 1,
        filter: 'all',
        searchQuery: '',
        weeklyFocusMinutes: 0,
        focusWeekStart: '',
        climateContext: 'Balanced',
        climateMessage: 'Adaptive systems are balanced and ready.'
    };

    let audioContext = null;
    let reminderIntervalId = null;
    let pomodoroIntervalId = null;
    let pomodoroRemainingSeconds = 25 * 60;
    let reminderEnabled = false;
    let reminderTimeValue = '';

    const reminderEnabledKey = 'habitforge_reminder_enabled';
    const reminderTimeKey = 'habitforge_reminder_time';
    const xpStorageKey = 'HABITFORGE_XP_BALANCE';
    const levelStorageKey = 'HABITFORGE_XP_LEVEL';
    const climateTemplates = [
        { label: 'Calm sunrise', weather: 'Clear skies', forecast: 'Momentum-friendly', difficultyBias: 'Adaptive-Low', message: 'The environment is calm; your habits can scale gently.' },
        { label: 'Urban pressure', weather: 'High humidity', forecast: 'Fast pace', difficultyBias: 'Balanced', message: 'Your system is sensing a focused yet steady operational rhythm.' },
        { label: 'Storm surge', weather: 'Heavy rain', forecast: 'Protective cadence', difficultyBias: 'Scale-Up', message: 'The climate is volatile—your routine should become more deliberate.' },
        { label: 'Cool recovery', weather: 'Cool breeze', forecast: 'Recovery window', difficultyBias: 'Adaptive-Low', message: 'The atmosphere is restorative; recover and reset with low-friction tasks.' }
    ];

    const elements = {
        coachFeedback: document.getElementById('coach-dynamic-feedback'),
        envWeather: document.getElementById('env-weather'),
        envForecast: document.getElementById('env-forecast'),
        graceTokensDisplay: document.getElementById('grace-tokens-display'),
        aiInput: document.getElementById('ai-nlp-input'),
        aiGenerateButton: document.getElementById('ai-generate-btn'),
        syncStatus: document.getElementById('sync-status-text'),
        biometricSyncButton: document.getElementById('biometric-sync-btn'),
        dashboardModeSelector: document.getElementById('dashboard-mode-selector'),
        exportButton: document.getElementById('export-json-btn'),
        importInput: document.getElementById('import-json-file'),
        progressText: document.getElementById('progress-text-pct'),
        progressFill: document.getElementById('progress-bar-fill'),
        weeklyFocusText: document.getElementById('weekly-focus-text'),
        customHabitDeadline: document.getElementById('custom-habit-deadline'),
        pomodoroTimeDisplay: document.getElementById('pomodoro-time-display'),
        pomodoroStartButton: document.getElementById('pomodoro-start-btn'),
        pomodoroPauseButton: document.getElementById('pomodoro-pause-btn'),
        pomodoroResetButton: document.getElementById('pomodoro-reset-btn'),
        habitSearchInput: document.getElementById('habit-search-input'),
        useGraceTokenButton: document.getElementById('use-grace-token-btn'),
        customHabitTitle: document.getElementById('custom-habit-title'),
        customHabitCategory: document.getElementById('custom-habit-category'),
        customHabitPriority: document.getElementById('custom-habit-priority'),
        customHabitFrequency: document.getElementById('custom-habit-frequency'),
        addCustomHabitButton: document.getElementById('add-custom-habit-btn'),
        presetBar: document.querySelector('.preset-bar'),
        challengeName: document.getElementById('challenge-name'),
        challengeDuration: document.getElementById('challenge-duration'),
        challengeStartDate: document.getElementById('challenge-start-date'),
        challengeHabitsInput: document.getElementById('challenge-habits'),
        createChallengeButton: document.getElementById('create-challenge-btn'),
        activeChallengeWidget: document.getElementById('active-challenge-widget'),
        heatmapGrid: document.getElementById('heatmap-grid'),
        filterNavigationBar: document.getElementById('filter-navigation-bar'),
        habitList: document.getElementById('render-target-list'),
        reminderToggle: document.getElementById('reminder-toggle'),
        reminderTime: document.getElementById('reminder-time'),
        saveReminderButton: document.getElementById('save-reminder-btn')
    };

    const createAudioEngine = () => {
        try {
            return new (window.AudioContext || window.webkitAudioContext)();
        } catch (error) {
            console.warn('Web Audio API is unavailable:', error);
            return null;
        }
    };

    const createHabitId = () => {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return `habit-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    };

    const sanitize = (value) => String(value || '').replace(/[<>&"'`]/g, (character) => {
        const map = {
            '<': '&lt;',
            '>': '&gt;',
            '&': '&amp;',
            '"': '&quot;',
            "'": '&#39;',
            '`': '&#96;'
        };
        return map[character] || character;
    });

    const PRAYER_SUBTASKS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    const HYDRATION_SUBTASKS = Array.from({ length: 8 }, (_, index) => `Glass ${index + 1}`);

    const deriveSubtaskLabels = (title, frequency) => {
        const titleLower = String(title || '').toLowerCase();
        if (frequency === 5 && /(pray|prayers|namaz|salah)/.test(titleLower)) {
            return PRAYER_SUBTASKS;
        }
        if (frequency === 8 && /(hydrate|hydration|water|glass)/.test(titleLower)) {
            return HYDRATION_SUBTASKS;
        }
        return null;
    };

    const createSubtaskList = (count, labels) => {
        return Array.from({ length: count }, (_, index) => ({
            id: `subtask-${Date.now()}-${index}-${Math.random().toString(16).slice(2, 8)}`,
            label: labels && labels[index] ? labels[index] : `Step ${index + 1}`,
            completed: false
        }));
    };

    const getTodayKey = () => new Date().toISOString().slice(0, 10);

    const calculateStreak = (historyEntries) => {
        if (!Array.isArray(historyEntries) || historyEntries.length === 0) {
            return 0;
        }

        const uniqueDays = Array.from(new Set(historyEntries)).sort().reverse();
        let streak = 0;
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        for (const day of uniqueDays) {
            const entry = new Date(day);
            entry.setHours(0, 0, 0, 0);
            if (entry.getTime() === today.getTime()) {
                streak += 1;
                today.setDate(today.getDate() - 1);
            } else {
                break;
            }
        }

        return streak;
    };

    const calculateLevel = (xp) => Math.max(1, Math.floor((Number(xp) || 0) / 100) + 1);

    const getLevelProgress = (xp, level) => {
        const currentXp = Number(xp) || 0;
        const currentLevel = Math.max(1, Number(level) || calculateLevel(currentXp));
        const previousLevelXp = (currentLevel - 1) * 100;
        const nextLevelXp = currentLevel * 100;
        const progressValue = nextLevelXp === previousLevelXp ? 100 : Math.round(((currentXp - previousLevelXp) / (nextLevelXp - previousLevelXp)) * 100);
        return Math.min(100, Math.max(0, progressValue));
    };

    const calculateHabitStrength = (habit) => {
        const streak = Number(habit.streak) || 0;
        const historyCount = Array.isArray(habit.history) ? habit.history.length : 0;
        const consistencyScore = Math.min(30, historyCount * 3);
        const streakScore = Math.min(40, streak * 10);
        const completionScore = habit.completed ? 10 : 0;
        return Math.min(100, 20 + streakScore + consistencyScore + completionScore);
    };

    const getCompletedSubtaskCount = (habit) => {
        if (!Array.isArray(habit.subtasks) || habit.subtasks.length === 0) {
            return 0;
        }
        return habit.subtasks.filter((subtask) => subtask.completed).length;
    };

    const isHabitFullyComplete = (habit) => {
        if (!Array.isArray(habit.subtasks) || habit.subtasks.length === 0) {
            return Boolean(habit.completed);
        }
        return habit.subtasks.every((subtask) => subtask.completed);
    };

    const loadXpState = () => {
        state.xp = Number(localStorage.getItem(xpStorageKey)) || 0;
        state.level = calculateLevel(state.xp);
    };

    const persistXpState = () => {
        localStorage.setItem(xpStorageKey, String(state.xp));
        localStorage.setItem(levelStorageKey, String(state.level));
    };

    const addExperience = (amount) => {
        state.xp = Math.max(0, Number(state.xp) + Number(amount));
        state.level = calculateLevel(state.xp);
        persistXpState();
    };

    const getDisplayDifficulty = (habit) => {
        if (state.climateContext === 'Scale-Up') {
            return habit.difficulty === 'Adaptive-Low' ? 'Balanced' : habit.difficulty;
        }
        if (state.climateContext === 'Adaptive-Low') {
            return habit.difficulty === 'Scale-Up' ? 'Balanced' : 'Adaptive-Low';
        }
        return habit.difficulty;
    };

    const getVisibleHabits = () => {
        const query = String(state.searchQuery || '').trim().toLowerCase();
        let visibleHabits = state.telemetry.slice();
        if (state.filter === 'Health') {
            visibleHabits = visibleHabits.filter((habit) => habit.category === 'Health');
        } else if (state.filter === 'Work') {
            visibleHabits = visibleHabits.filter((habit) => habit.category === 'Engineering');
        } else if (state.filter === 'Education') {
            visibleHabits = visibleHabits.filter((habit) => habit.category === 'Learning');
        } else if (state.filter === 'Mind') {
            visibleHabits = visibleHabits.filter((habit) => habit.category === 'Mind');
        }

        if (query) {
            visibleHabits = visibleHabits.filter((habit) => {
                return habit.name.toLowerCase().includes(query) || habit.category.toLowerCase().includes(query);
            });
        }

        return visibleHabits;
    };

    const getCompletionMetrics = () => {
        const total = state.telemetry.length;
        const completed = state.telemetry.filter((habit) => habit.completed).length;
        const rate = total === 0 ? 0 : Math.round((completed / total) * 100);
        return { total, completed, rate };
    };

    const updateTokenDisplay = () => {
        if (elements.graceTokensDisplay) {
            elements.graceTokensDisplay.textContent = state.shieldTokens;
        }
    };

    const persistState = () => {
        if (database) {
            state.telemetry = database.saveTelemetryDataset ? database.saveTelemetryDataset(state.telemetry) : state.telemetry;
            state.historyMap = database.saveHeatmapDataset ? database.saveHeatmapDataset(state.historyMap) : state.historyMap;
            if (database.saveShieldTokens) {
                database.saveShieldTokens(state.shieldTokens);
            }
        }
        persistXpState();
        localStorage.setItem('HABITFORGE_LAST_DATE', getTodayKey());
    };

    const CHALLENGE_STORAGE_KEY = 'HABITFORGE_ACTIVE_CHALLENGE';

    const loadActiveChallenge = () => {
        try {
            const raw = localStorage.getItem(CHALLENGE_STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    };

    const saveActiveChallenge = (challenge) => {
        if (!challenge) {
            localStorage.removeItem(CHALLENGE_STORAGE_KEY);
            return;
        }
        localStorage.setItem(CHALLENGE_STORAGE_KEY, JSON.stringify(challenge));
    };

    const clearActiveChallenge = () => {
        saveActiveChallenge(null);
        if (elements.activeChallengeWidget) {
            elements.activeChallengeWidget.innerHTML = '';
        }
        showToast('Active challenge cleared.');
    };

    const getHabitIdByName = (name) => {
        const lower = String(name || '').trim().toLowerCase();
        return state.telemetry.find((h) => h.name && h.name.toLowerCase() === lower)?.id || null;
    };

    const computeChallengeMetrics = (challenge) => {
        if (!challenge) return { elapsed: 0, completedDays: 0, remaining: 0 };
        const start = new Date(challenge.startDate);
        start.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const msPerDay = 86400000;
        const elapsed = Math.min(challenge.durationDays, Math.floor((today.getTime() - start.getTime()) / msPerDay) + 1);
        const remaining = Math.max(0, challenge.durationDays - elapsed);

        // compute completedDays: days in range where all selected habits have that day in their history
        const selectedIds = Array.isArray(challenge.selectedHabitIds) ? challenge.selectedHabitIds : [];
        let completedDays = 0;
        for (let offset = 0; offset < challenge.durationDays; offset += 1) {
            const cursor = new Date(start.getTime() + offset * msPerDay);
            const cursorKey = cursor.toISOString().slice(0, 10);
            if (cursor > today) break;
            const allDone = selectedIds.length > 0 && selectedIds.every((hid) => {
                const habit = state.telemetry.find((h) => h.id === hid);
                return habit && Array.isArray(habit.history) && habit.history.includes(cursorKey);
            });
            if (allDone) completedDays += 1;
        }

        return { elapsed, completedDays, remaining };
    };

    const renderActiveChallengeWidget = () => {
        const challenge = loadActiveChallenge();
        const container = elements.activeChallengeWidget;
        if (!container) return;
        if (!challenge) {
            container.innerHTML = '<div class="no-active-challenge"><strong>No active challenge. Create one above.</strong></div>';
            return;
        }
        const metrics = computeChallengeMetrics(challenge);
        const pct = Math.min(100, Math.round((metrics.completedDays / Math.max(1, challenge.durationDays)) * 100));
        const elapsedLabel = Math.min(metrics.elapsed, challenge.durationDays);
        const remaining = metrics.remaining;
        const selectedNames = (Array.isArray(challenge.selectedHabitIds) ? challenge.selectedHabitIds : []).map((id) => state.telemetry.find((h) => h.id === id)?.name || '').filter(Boolean);

        container.innerHTML = `
            <div class="challenge-widget">
                <div class="challenge-header"><strong>${sanitize(challenge.name)}</strong></div>
                <div class="challenge-body">
                    <div class="challenge-count">Day ${sanitize(String(elapsedLabel))} of ${sanitize(String(challenge.durationDays))} • ${sanitize(String(remaining))} Days Remaining</div>
                    <div class="challenge-progress-shell"><div class="challenge-progress-fill" style="width:${pct}%"></div></div>
                    <div class="challenge-pct">${pct}% complete (${metrics.completedDays} days fully completed)</div>
                    <div class="challenge-habits">Included: ${sanitize(selectedNames.join(', ') || '—')}</div>
                </div>
                <div class="challenge-actions">
                    <button type="button" id="end-challenge-btn" class="secondary-btn">End Challenge</button>
                </div>
            </div>
        `;

        const endBtn = container.querySelector('#end-challenge-btn');
        if (endBtn) {
            endBtn.addEventListener('click', () => {
                if (window.confirm('End and clear the active challenge?')) {
                    clearActiveChallenge();
                    renderAutonomousDashboard();
                }
            });
        }
    };

    const createChallengeFromForm = () => {
        const name = String(elements.challengeName?.value || '').trim();
        const duration = Math.max(1, Number(elements.challengeDuration?.value) || 30);
        const startValue = elements.challengeStartDate?.value || getTodayKey();
        const habitsText = String(elements.challengeHabitsInput?.value || '').trim();

        if (!name) {
            showToast('Provide a challenge name.');
            return;
        }

        // parse habit names and ensure habit entries exist
        const habitNames = habitsText ? habitsText.split(',').map((s) => s.trim()).filter(Boolean) : [];
        const selectedIds = [];
        habitNames.forEach((hname) => {
            const existingId = getHabitIdByName(hname);
            if (existingId) {
                selectedIds.push(existingId);
                return;
            }
            // create habit (avoid duplicates by name)
            const frequency = /(pray|prayers|namaz|salah|5 times)/i.test(hname) ? 5 : 1;
            const labels = deriveSubtaskLabels(hname, frequency);
            const newHabit = {
                id: createHabitId(),
                name: hname,
                category: /(gym|workout|fitness)/i.test(hname) ? 'Health' : /(study|learn|code|read)/i.test(hname) ? 'Learning' : 'Mind',
                difficulty: 'Balanced',
                completed: false,
                streak: 0,
                history: [],
                createdAt: new Date().toISOString(),
                isActive: true,
                frequency,
                subtasks: frequency > 1 ? createSubtaskList(frequency, labels) : []
            };
            state.telemetry.unshift(newHabit);
            selectedIds.push(newHabit.id);
        });

        // If no habits were provided, leave selectedHabits empty; user may add later
        const challenge = {
            id: `challenge-${Date.now()}`,
            name,
            startDate: startValue,
            durationDays: Number(duration),
            selectedHabitIds: selectedIds,
            createdAt: new Date().toISOString()
        };

        saveActiveChallenge(challenge);
        persistState();
        renderActiveChallengeWidget();
        renderAutonomousDashboard();
        showToast('Target challenge created and saved.');
    };

    const hasTriggeredConfettiToday = () => localStorage.getItem('HABITFORGE_CONFETTI_TRIGGER_DATE') === getTodayKey();
    const markConfettiTriggered = () => localStorage.setItem('HABITFORGE_CONFETTI_TRIGGER_DATE', getTodayKey());

    const triggerConfetti = () => {
        const colors = ['#22c55e', '#38bdf8', '#f97316', '#fde047', '#f472b6'];
        const confettiContainer = document.createElement('div');
        confettiContainer.className = 'confetti-container';
        for (let i = 0; i < 24; i += 1) {
            const piece = document.createElement('div');
            piece.className = 'confetti-piece';
            const left = Math.floor(Math.random() * 100);
            const delay = Math.random() * 0.6;
            const size = `${Math.floor(6 + Math.random() * 8)}px`;
            piece.style.backgroundColor = colors[i % colors.length];
            piece.style.left = `${left}%`;
            piece.style.width = size;
            piece.style.height = `${Math.floor(4 + Math.random() * 6)}px`;
            piece.style.animationDelay = `${delay}s`;
            piece.style.transform = `rotate(${Math.random() * 360}deg)`;
            confettiContainer.appendChild(piece);
        }
        document.body.appendChild(confettiContainer);
        window.setTimeout(() => {
            if (confettiContainer.parentNode) {
                confettiContainer.parentNode.removeChild(confettiContainer);
            }
        }, 1800);
    };

    const setCoachFeedback = (message) => {
        if (elements.coachFeedback) {
            elements.coachFeedback.textContent = message;
        }
    };

    const showToast = (message) => {
        setCoachFeedback(message);
    };

    const getWeekStart = (date) => {
        const current = new Date(date);
        const day = current.getDay();
        const diff = current.getDate() - day + (day === 0 ? -6 : 1);
        const weekStart = new Date(current.setDate(diff));
        weekStart.setHours(0, 0, 0, 0);
        return weekStart.toISOString().slice(0, 10);
    };

    const loadWeeklyFocusState = () => {
        const rawValue = localStorage.getItem('HABITFORGE_WEEKLY_FOCUS_DATA');
        try {
            const payload = rawValue ? JSON.parse(rawValue) : null;
            const currentWeek = getWeekStart(getTodayKey());
            if (!payload || payload.startOfWeek !== currentWeek) {
                state.weeklyFocusMinutes = 0;
                state.focusWeekStart = currentWeek;
                persistWeeklyFocusState();
                return;
            }
            state.weeklyFocusMinutes = Number(payload.minutes) || 0;
            state.focusWeekStart = payload.startOfWeek || currentWeek;
        } catch (error) {
            state.weeklyFocusMinutes = 0;
            state.focusWeekStart = getWeekStart(getTodayKey());
            persistWeeklyFocusState();
        }
    };

    const persistWeeklyFocusState = () => {
        localStorage.setItem('HABITFORGE_WEEKLY_FOCUS_DATA', JSON.stringify({
            startOfWeek: state.focusWeekStart || getWeekStart(getTodayKey()),
            minutes: state.weeklyFocusMinutes
        }));
    };

    const formatWeeklyFocus = () => {
        const hours = Math.floor(state.weeklyFocusMinutes / 60);
        const minutes = state.weeklyFocusMinutes % 60;
        return `${hours}h ${minutes}m`;
    };

    const getDueBadgeText = (habit) => {
        if (!habit.dueDate) {
            return '';
        }
        const dueDate = new Date(habit.dueDate);
        dueDate.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const diffDays = Math.ceil((dueDate - today) / 86400000);
        if (diffDays < 0) {
            return `⏰ Overdue ${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'}`;
        }
        if (diffDays === 0) {
            return '⏰ Due today';
        }
        return `⏰ Due in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
    };

    const playChime = () => {
        if (!audioContext) {
            return;
        }
        if (audioContext.state === 'suspended') {
            audioContext.resume().catch(() => {});
        }
        const now = audioContext.currentTime;
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(now);
        oscillator.stop(now + 1);
    };

    const setPomodoroDisplay = (seconds) => {
        const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
        const secs = String(seconds % 60).padStart(2, '0');
        if (elements.pomodoroTimeDisplay) {
            elements.pomodoroTimeDisplay.textContent = `${mins}:${secs}`;
        }
    };

    const startPomodoro = () => {
        if (pomodoroIntervalId !== null) {
            return;
        }
        pomodoroIntervalId = window.setInterval(() => {
            pomodoroRemainingSeconds -= 1;
            setPomodoroDisplay(pomodoroRemainingSeconds);
            if (pomodoroRemainingSeconds <= 0) {
                window.clearInterval(pomodoroIntervalId);
                pomodoroIntervalId = null;
                pomodoroRemainingSeconds = 25 * 60;
                setPomodoroDisplay(pomodoroRemainingSeconds);
                addExperience(25);
                state.weeklyFocusMinutes += 25;
                persistWeeklyFocusState();
                updateProgressUI();
                showToast('Focus session complete! +25 XP awarded.');
                playChime();
                alert('25-minute focus session completed. +25 XP awarded!');
            }
        }, 1000);
    };

    const pausePomodoro = () => {
        if (pomodoroIntervalId !== null) {
            window.clearInterval(pomodoroIntervalId);
            pomodoroIntervalId = null;
        }
    };

    const resetPomodoro = () => {
        pausePomodoro();
        pomodoroRemainingSeconds = 25 * 60;
        setPomodoroDisplay(pomodoroRemainingSeconds);
    };

    const applyStudentPreset = (presetKey) => {
        const presets = {
            'daily-prayers': {
                title: 'Daily 5 Prayers',
                category: 'Mind',
                difficulty: 'Balanced',
                frequency: 5,
                labels: PRAYER_SUBTASKS
            },
            'daily-gym': { title: 'Daily Gym & Physical Fitness', category: 'Health', difficulty: 'Scale-Up', frequency: 1 },
            'focused-study': { title: 'Focused study sprint', category: 'Learning', difficulty: 'Adaptive-Low', frequency: 1 },
            'exam-revision': { title: 'Exam Revision', category: 'Learning', difficulty: 'Balanced', frequency: 1 },
            'code-sprint': { title: 'Code Sprint', category: 'Engineering', difficulty: 'Balanced', frequency: 1 },
            'book-chapter': { title: 'Book Chapter', category: 'Learning', difficulty: 'Adaptive-Low', frequency: 1 }
        };
        const preset = presets[presetKey];
        if (!preset) {
            return;
        }
        if (state.telemetry.some((habit) => habit.name.toLowerCase() === preset.title.toLowerCase())) {
            showToast('Preset habit already exists.');
            return;
        }
        const newHabit = {
            id: createHabitId(),
            name: preset.title,
            category: preset.category,
            difficulty: preset.difficulty,
            completed: false,
            streak: 0,
            history: [],
            dueDate: '',
            createdAt: new Date().toISOString(),
            isActive: true,
            frequency: Number(preset.frequency) || 1,
            subtasks: Number(preset.frequency) > 1 ? createSubtaskList(Number(preset.frequency), preset.labels) : []
        };
        state.telemetry.unshift(newHabit);
        persistState();
        renderAutonomousDashboard();
        showToast('Student preset habit added.');
    };

    const addCustomHabit = () => {
        const title = String(elements.customHabitTitle?.value || '').trim();
        const category = String(elements.customHabitCategory?.value || 'Health');
        const difficulty = String(elements.customHabitPriority?.value || 'Balanced');
        const frequency = Math.max(1, Number(elements.customHabitFrequency?.value) || 1);
        if (!title) {
            showToast('Enter a habit title before adding.');
            return;
        }
        if (state.telemetry.some((habit) => habit.name.toLowerCase() === title.toLowerCase())) {
            showToast('This habit already exists in your queue.');
            return;
        }
        const customLabels = deriveSubtaskLabels(title, frequency);
        const subtasks = frequency > 1 ? createSubtaskList(frequency, customLabels) : [];
        const newHabit = {
            id: createHabitId(),
            name: title,
            category,
            difficulty,
            dueDate: String(elements.customHabitDeadline?.value || ''),
            completed: false,
            streak: 0,
            history: [],
            createdAt: new Date().toISOString(),
            isActive: true,
            frequency,
            subtasks
        };
        state.telemetry.unshift(newHabit);
        persistState();
        renderAutonomousDashboard();
        showToast('Custom habit added successfully.');
        if (elements.customHabitTitle) {
            elements.customHabitTitle.value = '';
        }
        if (elements.customHabitFrequency) {
            elements.customHabitFrequency.value = '1';
        }
    };

    const resetDailyChecklist = () => {
        const lastDate = localStorage.getItem('HABITFORGE_LAST_DATE');
        const today = getTodayKey();
        if (lastDate && lastDate !== today) {
            state.telemetry = state.telemetry.map((habit) => {
                const resetHabit = { ...habit, completed: false };
                if (Array.isArray(resetHabit.subtasks)) {
                    resetHabit.subtasks = resetHabit.subtasks.map((subtask) => ({ ...subtask, completed: false }));
                }
                return resetHabit;
            });
            showToast('Daily checklist refreshed for the new day.');
            persistState();
        }
        localStorage.setItem('HABITFORGE_LAST_DATE', today);
    };

    const useGraceToken = () => {
        if (state.shieldTokens <= 0) {
            showToast('No grace tokens available.');
            return;
        }
        const eligibleHabits = state.telemetry.filter((habit) => habit.streak === 0 && !habit.completed);
        if (eligibleHabits.length === 0) {
            showToast('Select a habit with 0 streak to use a grace token.');
            return;
        }
        let target = eligibleHabits[0];
        if (eligibleHabits.length > 1) {
            const options = eligibleHabits.map((habit, index) => `${index + 1}. ${habit.name}`).join('\n');
            const choice = window.prompt(`Select a habit to protect with a grace token:\n${options}`);
            const index = parseInt(choice, 10);
            if (!Number.isFinite(index) || index < 1 || index > eligibleHabits.length) {
                showToast('Grace token usage cancelled.');
                return;
            }
            target = eligibleHabits[index - 1];
        }
        target.streak += 1;
        state.shieldTokens -= 1;
        persistState();
        renderAutonomousDashboard();
        showToast(`Grace token used on ${target.name}. Streak boosted.`);
    };

    const updateHabit = (habitId, updates) => {
        const habit = state.telemetry.find((item) => item.id === habitId);
        if (!habit) {
            return;
        }
        Object.assign(habit, updates);
        persistState();
        renderAutonomousDashboard();
        showToast('Habit updated successfully.');
    };

    const promptEditHabit = (taskId) => {
        const habit = state.telemetry.find((item) => item.id === taskId);
        if (!habit) {
            return;
        }
        const newTitle = window.prompt('Update habit title', habit.name);
        if (!newTitle) {
            return;
        }
        const normalizedTitle = newTitle.trim();
        if (!normalizedTitle) {
            showToast('Habit title cannot be empty.');
            return;
        }
        if (state.telemetry.some((item) => item.id !== taskId && item.name.toLowerCase() === normalizedTitle.toLowerCase())) {
            showToast('Another habit already uses that title.');
            return;
        }
        const newCategory = window.prompt('Update category (Health, Engineering, Learning, Mind)', habit.category);
        const categoryValue = newCategory ? newCategory.trim() : habit.category;
        const categoryOptions = ['Health', 'Engineering', 'Learning', 'Mind'];
        const updates = { name: normalizedTitle };
        if (categoryValue && categoryOptions.includes(categoryValue)) {
            updates.category = categoryValue;
        }
        updateHabit(taskId, updates);
    };

    const updateProgressUI = () => {
        const metrics = getCompletionMetrics();
        const level = Math.max(1, Number(state.level) || calculateLevel(state.xp));
        const progressValue = getLevelProgress(state.xp, level);
        if (elements.progressText) {
            elements.progressText.textContent = `Level ${level} • ${state.xp} XP • ${metrics.rate}% complete`;
        }
        if (elements.progressFill) {
            elements.progressFill.style.width = `${metrics.rate}%`;
        }
        if (elements.progressFill) {
            elements.progressFill.setAttribute('aria-valuenow', String(metrics.rate));
            elements.progressFill.setAttribute('aria-valuemin', '0');
            elements.progressFill.setAttribute('aria-valuemax', '100');
        }
        if (elements.weeklyFocusText) {
            elements.weeklyFocusText.textContent = formatWeeklyFocus();
        }
        if (metrics.rate === 100 && state.telemetry.length > 0 && !hasTriggeredConfettiToday()) {
            triggerConfetti();
            markConfettiTriggered();
        }
    };

    const renderHeatmap = () => {
        if (!elements.heatmapGrid) {
            return;
        }

        const last30Days = [];
        const today = new Date();
        for (let offset = 29; offset >= 0; offset -= 1) {
            const cursor = new Date(today);
            cursor.setDate(today.getDate() - offset);
            last30Days.push(cursor.toISOString().slice(0, 10));
        }

        elements.heatmapGrid.innerHTML = '';
        const fragment = document.createDocumentFragment();
        last30Days.forEach((day) => {
            const count = Number(state.historyMap[day]) || 0;
            const level = count >= 3 ? 3 : count >= 2 ? 2 : count >= 1 ? 1 : 0;
            const node = document.createElement('div');
            node.className = `heatmap-node active-${level}`;
            node.setAttribute('title', `${day}: ${count} completions`);
            fragment.appendChild(node);
        });
        elements.heatmapGrid.appendChild(fragment);
    };

    const renderFilterNavigation = () => {
        if (!elements.filterNavigationBar) {
            return;
        }
        const filters = [
            { key: 'all', label: 'All' },
            { key: 'Health', label: 'Health' },
            { key: 'Work', label: 'Work' },
            { key: 'Education', label: 'Education' },
            { key: 'Mind', label: 'Mind' }
        ];
        elements.filterNavigationBar.innerHTML = '';
        const fragment = document.createDocumentFragment();
        filters.forEach((filter) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `filter-chip${state.filter === filter.key ? ' active-chip' : ''}`;
            button.dataset.filter = filter.key;
            button.textContent = filter.label;
            fragment.appendChild(button);
        });
        elements.filterNavigationBar.appendChild(fragment);
    };

    const renderAutonomousDashboard = () => {
        if (!elements.habitList) {
            return;
        }

        const visibleHabits = getVisibleHabits();
        elements.habitList.innerHTML = '';

        if (visibleHabits.length === 0) {
            const emptyItem = document.createElement('li');
            emptyItem.className = 'habit-intelligence-card';
            emptyItem.innerHTML = '<strong>No active tasks in this lane.</strong><p class="meta-text">Generate a new plan from the AI command console to seed the queue.</p>';
            elements.habitList.appendChild(emptyItem);
            updateProgressUI();
            renderHeatmap();
            return;
        }

        const fragment = document.createDocumentFragment();
        visibleHabits.forEach((habit) => {
            const displayDifficulty = getDisplayDifficulty(habit);
            const item = document.createElement('li');
            item.className = `habit-intelligence-card${habit.completed ? ' completed' : ''}`;
            const strengthScore = calculateHabitStrength(habit);
            const dueBadgeText = sanitize(getDueBadgeText(habit));
            const hasSubtasks = Array.isArray(habit.subtasks) && habit.subtasks.length > 0;
            const completedSubtasks = getCompletedSubtaskCount(habit);
            const subtaskProgressText = hasSubtasks ? `${completedSubtasks}/${habit.subtasks.length} completed` : '';
            const subtaskSection = hasSubtasks ? `
                <div class="habit-subtask-group">
                    <div class="habit-subtask-header">Daily progress: ${sanitize(subtaskProgressText)}</div>
                    <ul class="subtask-list">
                        ${habit.subtasks.map((subtask) => `
                            <li class="subtask-item">
                                <label class="task-check subtask-check">
                                    <input type="checkbox" data-action="toggle-subtask" data-habit-id="${sanitize(habit.id)}" data-subtask-id="${sanitize(subtask.id)}" ${subtask.completed ? 'checked' : ''}>
                                    <span>${sanitize(subtask.label)}</span>
                                </label>
                            </li>
                        `).join('')}
                    </ul>
                </div>
            ` : '';

            item.innerHTML = `
                <div class="habit-intelligence-card-header">
                    <div>
                        <strong>${sanitize(habit.name)}</strong>
                        <p class="meta-text">${sanitize(habit.category)}</p>
                        ${dueBadgeText ? `<p class="due-badge">${dueBadgeText}</p>` : ''}
                    </div>
                    <span class="quest-badge" data-difficulty="${sanitize(displayDifficulty)}">
                        <span class="difficulty-dot" data-difficulty="${sanitize(displayDifficulty)}"></span>
                        ${sanitize(displayDifficulty)}
                    </span>
                </div>
                <div class="habit-strength-badge">Habit Strength ${sanitize(strengthScore)}%</div>
                ${subtaskSection}
                <div class="task-footer">
                    <span class="task-meta">Streak ${sanitize(habit.streak)} • ${hasSubtasks ? sanitize(subtaskProgressText) : habit.completed ? 'Protected' : 'Pending'}</span>
                    <div class="task-actions">
                        <label class="task-check">
                            <input type="checkbox" data-action="toggle" data-id="${sanitize(habit.id)}" ${habit.completed ? 'checked' : ''}>
                            <span>${habit.completed ? 'Completed' : 'Complete'}</span>
                        </label>
                        <button type="button" class="task-edit" data-action="edit" data-id="${sanitize(habit.id)}" aria-label="Edit habit">✏️</button>
                        <button type="button" class="task-delete" data-action="delete" data-id="${sanitize(habit.id)}" aria-label="Delete habit">🗑️</button>
                    </div>
                </div>
            `;
            fragment.appendChild(item);
        });

        elements.habitList.appendChild(fragment);
        updateProgressUI();
        updateTokenDisplay();
        renderHeatmap();
        renderActiveChallengeWidget();
    };

    const playRewardTone = () => {
        if (!audioContext) {
            return;
        }
        if (audioContext.state === 'suspended') {
            audioContext.resume().catch(() => {});
        }
        const now = audioContext.currentTime;
        const gain = audioContext.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.16, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
        gain.connect(audioContext.destination);
        [523.25, 659.25, 783.99].forEach((frequency) => {
            const oscillator = audioContext.createOscillator();
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(frequency, now);
            oscillator.connect(gain);
            oscillator.start(now);
            oscillator.stop(now + 0.45);
        });
    };

    const triggerRandomRewardSystem = () => {
        playRewardTone();
        const rewardRoll = Math.random();
        if (rewardRoll > 0.66) {
            state.shieldTokens += 1;
            showToast('Shield token granted. Your streak protection reserve has expanded.');
        } else if (rewardRoll > 0.33) {
            showToast('Momentum surge detected. Keep your cadence alive.');
        } else {
            showToast('Reward pulse emitted. Recovery path remains intact.');
        }
        persistState();
        updateTokenDisplay();
    };

    const removeSystemTask = (taskId) => {
        const taskIndex = state.telemetry.findIndex((habit) => habit.id === taskId);
        if (taskIndex === -1) {
            return false;
        }
        if (!window.confirm('Delete this habit permanently from your system task queue?')) {
            return false;
        }
        state.telemetry.splice(taskIndex, 1);
        persistState();
        renderAutonomousDashboard();
        showToast('Habit removed from the system task queue.');
        return true;
    };

    const mutateTargetNodeState = (recordId) => {
        const targetHabit = state.telemetry.find((habit) => habit.id === recordId);
        if (!targetHabit) {
            return;
        }
        const todayKey = getTodayKey();
        const historySet = new Set(Array.isArray(targetHabit.history) ? targetHabit.history : []);
        const nextCompleted = !targetHabit.completed;
        if (Array.isArray(targetHabit.subtasks) && targetHabit.subtasks.length > 0) {
            targetHabit.subtasks.forEach((subtask) => {
                subtask.completed = nextCompleted;
            });
        }
        if (nextCompleted) {
            historySet.add(todayKey);
        } else {
            historySet.delete(todayKey);
            if (Number(state.historyMap[todayKey]) > 0) {
                state.historyMap[todayKey] -= 1;
                if (state.historyMap[todayKey] <= 0) {
                    delete state.historyMap[todayKey];
                }
            }
        }
        const nextHistory = Array.from(historySet).sort();
        targetHabit.completed = nextCompleted;
        targetHabit.history = nextHistory;
        targetHabit.streak = calculateStreak(nextHistory);
        if (nextCompleted) {
            state.historyMap[todayKey] = (Number(state.historyMap[todayKey]) || 0) + 1;
            addExperience(15);
            triggerRandomRewardSystem();
            showToast(`Habit completed! +15 XP earned. Level ${state.level} now.`);
        }
        persistState();
        renderAutonomousDashboard();
    };

    const mutateSubtaskState = (habitId, subtaskId, completed) => {
        const targetHabit = state.telemetry.find((habit) => habit.id === habitId);
        if (!targetHabit || !Array.isArray(targetHabit.subtasks)) {
            return;
        }

        const subtask = targetHabit.subtasks.find((item) => item.id === subtaskId);
        if (!subtask) {
            return;
        }

        subtask.completed = Boolean(completed);
        const todayKey = getTodayKey();
        const historySet = new Set(Array.isArray(targetHabit.history) ? targetHabit.history : []);
        const fullyComplete = isHabitFullyComplete(targetHabit);

        if (fullyComplete && !targetHabit.completed) {
            targetHabit.completed = true;
            historySet.add(todayKey);
            state.historyMap[todayKey] = (Number(state.historyMap[todayKey]) || 0) + 1;
            addExperience(15);
            triggerRandomRewardSystem();
            showToast(`Habit completed! +15 XP earned. Level ${state.level} now.`);
        }

        if (!fullyComplete && targetHabit.completed) {
            targetHabit.completed = false;
            historySet.delete(todayKey);
            if (Number(state.historyMap[todayKey]) > 0) {
                state.historyMap[todayKey] -= 1;
                if (state.historyMap[todayKey] <= 0) {
                    delete state.historyMap[todayKey];
                }
            }
        }

        targetHabit.history = Array.from(historySet).sort();
        targetHabit.streak = calculateStreak(targetHabit.history);
        persistState();
        renderAutonomousDashboard();
    };

    const addHabitsFromIntent = (intentText) => {
        const intentTextLower = String(intentText || '').toLowerCase();
        if (/(\bpray|prayers|namaz|salah\b|\b5 times\b)/.test(intentTextLower)) {
            const title = 'Daily 5 Prayers';
            if (state.telemetry.some((habit) => habit.name.toLowerCase() === title.toLowerCase())) {
                showToast('Daily 5 Prayers already exists in your queue.');
                return;
            }
            state.telemetry.unshift({
                id: createHabitId(),
                name: title,
                category: 'Mind',
                difficulty: 'Balanced',
                completed: false,
                streak: 0,
                history: [],
                createdAt: new Date().toISOString(),
                isActive: true,
                frequency: 5,
                subtasks: createSubtaskList(5, PRAYER_SUBTASKS)
            });
            persistState();
            renderAutonomousDashboard();
            showToast('Daily 5 Prayers habit created with sub-checkpoints.');
            return;
        }

        if (/(\b8 glasses\b|\beight glasses\b|\bhydrate\b|\bwater\b)/.test(intentTextLower)) {
            const title = 'Hydration - 8 Glasses';
            if (state.telemetry.some((habit) => habit.name.toLowerCase() === title.toLowerCase())) {
                showToast('Hydration habit already exists in your queue.');
                return;
            }
            state.telemetry.unshift({
                id: createHabitId(),
                name: title,
                category: 'Health',
                difficulty: 'Balanced',
                completed: false,
                streak: 0,
                history: [],
                createdAt: new Date().toISOString(),
                isActive: true,
                frequency: 8,
                subtasks: createSubtaskList(8, HYDRATION_SUBTASKS)
            });
            persistState();
            renderAutonomousDashboard();
            showToast('Hydration habit created with 8 glasses sub-checkpoints.');
            return;
        }

        const anchors = [
            { keywords: ['gym', 'workout', 'cardio', 'fitness', 'exercise'], name: 'Daily Gym & Physical Fitness', category: 'Health', difficulty: 'Scale-Up' },
            { keywords: ['weight'], name: 'Weight training circuit', category: 'Health', difficulty: 'Scale-Up' },
            { keywords: ['study web engineering'], name: 'Web Engineering Syllabus Review', category: 'Learning', difficulty: 'Balanced' },
            { keywords: ['assignment preparation'], name: 'Assignment Draft & Research', category: 'Learning', difficulty: 'Balanced' },
            { keywords: ['prepare viva slides'], name: 'Viva Presentation Practice', category: 'Learning', difficulty: 'Balanced' },
            { keywords: ['read research paper'], name: 'Academic Paper Reading', category: 'Learning', difficulty: 'Adaptive-Low' },
            { keywords: ['code'], name: 'Deep code sprint', category: 'Engineering', difficulty: 'Balanced' },
            { keywords: ['study'], name: 'Focused study sprint', category: 'Learning', difficulty: 'Adaptive-Low' },
            { keywords: ['read'], name: 'Read a focused chapter', category: 'Learning', difficulty: 'Adaptive-Low' },
            { keywords: ['meditate'], name: 'Meditation reset', category: 'Mind', difficulty: 'Adaptive-Low' }
        ];

        const matchedAnchors = anchors.filter((anchor) => anchor.keywords.some((keyword) => intentTextLower.includes(keyword)));
        if (matchedAnchors.length === 0) {
            showToast('No explicit coaching anchors were detected. Try including gym, workout, cardio, fitness, exercise, code, study, read, or meditate.');
            return;
        }

        const uniqueAnchors = matchedAnchors.filter((anchor) => {
            return !state.telemetry.some((habit) => habit.name.toLowerCase() === anchor.name.toLowerCase());
        });

        if (uniqueAnchors.length === 0) {
            showToast('All matching habits already exist in your queue. Duplicate prevention blocked additional entries.');
            return;
        }

        uniqueAnchors.forEach((anchor) => {
            const newHabit = {
                id: createHabitId(),
                name: anchor.name,
                category: anchor.category,
                difficulty: anchor.difficulty,
                completed: false,
                streak: 0,
                history: [],
                createdAt: new Date().toISOString(),
                isActive: true
            };
            state.telemetry.unshift(newHabit);
        });

        persistState();
        renderAutonomousDashboard();
        showToast(`AI plan injected ${uniqueAnchors.length} adaptive task(s).`);
    };

    const initializeContextSensorEngine = () => {
        const climateProfile = climateTemplates[Math.floor(Math.random() * climateTemplates.length)];
        state.climateContext = climateProfile.difficultyBias;
        state.climateMessage = climateProfile.message;
        if (elements.envWeather) {
            elements.envWeather.textContent = climateProfile.weather;
        }
        if (elements.envForecast) {
            elements.envForecast.textContent = climateProfile.forecast;
        }
        setCoachFeedback(`${climateProfile.label}: ${climateProfile.message}`);
    };

    const handleAIPlanGeneration = () => {
        const prompt = elements.aiInput?.value?.trim() || '';
        if (!prompt) {
            showToast('Describe the next intent before generating a plan.');
            return;
        }
        addHabitsFromIntent(prompt);
    };

    const handleBiometricSync = () => {
        if (elements.syncStatus) {
            elements.syncStatus.textContent = 'Status: Syncing wearable telemetry...';
        }
        window.setTimeout(() => {
            if (elements.syncStatus) {
                elements.syncStatus.textContent = 'Status: Wearables synced & telemetry updated live.';
            }
            alert('Wearables synced & telemetry updated live.');
            showToast('Wearables synced & telemetry updated live.');
        }, 800);
    };

    const handleModeSelection = (event) => {
        const selectedMode = event.target.value;
        alert(`Shared-space mode reconfigured to ${selectedMode}. Templates will re-arrange for the new operating rhythm.`);
    };

    const exportCurrentDataset = () => {
        const payload = {
            signature: 'HF_A9_INTEL',
            exportedAt: new Date().toISOString(),
            telemetry: state.telemetry,
            historyMap: state.historyMap,
            shieldTokens: state.shieldTokens,
            xp: state.xp,
            level: state.level,
            climateContext: state.climateContext,
            climateMessage: state.climateMessage
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = 'autonomous-behavioral-intelligence-suite.json';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
    };

    const importCurrentDataset = (file) => {
        if (!(file instanceof File)) {
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const payload = JSON.parse(String(reader.result));
                if (!payload || payload.signature !== 'HF_A9_INTEL') {
                    alert('Imported file is missing the required security signature.');
                    return;
                }
                state.telemetry = Array.isArray(payload.telemetry) ? payload.telemetry : [];
                state.historyMap = payload.historyMap || {};
                state.shieldTokens = Number(payload.shieldTokens) || 3;
                state.xp = Number(payload.xp) || 0;
                state.level = calculateLevel(state.xp);
                state.climateContext = payload.climateContext || state.climateContext;
                state.climateMessage = payload.climateMessage || state.climateMessage;
                persistState();
                renderAutonomousDashboard();
                updateTokenDisplay();
                alert('Secure import completed successfully.');
            } catch (error) {
                console.error('Import failed:', error);
                alert('Unable to import the selected JSON document.');
            }
        };
        reader.readAsText(file, 'UTF-8');
    };

    const clearReminderLoop = () => {
        if (reminderIntervalId !== null) {
            clearInterval(reminderIntervalId);
            reminderIntervalId = null;
        }
    };

    const checkReminderTime = () => {
        if (!reminderEnabled || !reminderTimeValue || typeof window.Notification === 'undefined') {
            return;
        }
        const now = new Date();
        const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        if (currentTime === reminderTimeValue && window.Notification.permission === 'granted') {
            new window.Notification('HabitForge Reminder', {
                body: 'Attention Syed Obaid Ur Rehman! Time to evaluate your daily checklist routines and protect your completion streaks.'
            });
        }
    };

    const startReminderLoop = () => {
        clearReminderLoop();
        if (!reminderEnabled || !reminderTimeValue) {
            return;
        }
        checkReminderTime();
        reminderIntervalId = window.setInterval(checkReminderTime, 60000);
    };

    const loadReminderPreferences = () => {
        reminderEnabled = localStorage.getItem(reminderEnabledKey) === 'true';
        reminderTimeValue = localStorage.getItem(reminderTimeKey) || '';
        if (elements.reminderToggle) {
            elements.reminderToggle.checked = reminderEnabled;
        }
        if (elements.reminderTime) {
            elements.reminderTime.value = reminderTimeValue;
        }
        if (reminderEnabled && reminderTimeValue) {
            startReminderLoop();
        }
    };

    const persistReminderPreferences = () => {
        localStorage.setItem(reminderEnabledKey, String(reminderEnabled));
        localStorage.setItem(reminderTimeKey, reminderTimeValue);
    };

    const handleReminderSave = () => {
        if (!elements.reminderToggle || !elements.reminderTime) {
            return;
        }
        reminderEnabled = elements.reminderToggle.checked;
        reminderTimeValue = elements.reminderTime.value;
        if (!reminderEnabled) {
            clearReminderLoop();
            localStorage.removeItem(reminderEnabledKey);
            localStorage.removeItem(reminderTimeKey);
            showToast('Reminder disabled.');
            return;
        }
        if (!reminderTimeValue) {
            showToast('Choose a reminder time before saving.');
            return;
        }
        if (typeof window.Notification === 'undefined') {
            showToast('This browser does not support notifications.');
            return;
        }
        if (window.Notification.permission === 'granted') {
            persistReminderPreferences();
            showToast('Reminder settings saved successfully.');
            startReminderLoop();
            return;
        }
        if (window.Notification.permission === 'denied') {
            showToast('Notifications are blocked for this browser.');
            return;
        }
        window.Notification.requestPermission().then((permission) => {
            if (permission === 'granted') {
                persistReminderPreferences();
                showToast('Reminder settings saved successfully.');
                startReminderLoop();
            } else {
                reminderEnabled = false;
                reminderTimeValue = '';
                if (elements.reminderToggle) {
                    elements.reminderToggle.checked = false;
                }
                if (elements.reminderTime) {
                    elements.reminderTime.value = '';
                }
                clearReminderLoop();
                localStorage.removeItem(reminderEnabledKey);
                localStorage.removeItem(reminderTimeKey);
                showToast('Notification permission was not granted.');
            }
        }).catch(() => {
            showToast('Unable to request notification permission right now.');
        });
    };

    const initializeApp = () => {
        audioContext = createAudioEngine();
        if (database) {
            state.telemetry = (database.loadTelemetryDataset ? database.loadTelemetryDataset() : []).map((item) => ({ ...item }));
            state.historyMap = database.loadHeatmapDataset ? database.loadHeatmapDataset() : {};
            state.shieldTokens = database.loadShieldTokens ? database.loadShieldTokens() : state.shieldTokens;
        }
        loadXpState();
        loadWeeklyFocusState();

        initializeContextSensorEngine();
        renderFilterNavigation();
        resetDailyChecklist();
        renderAutonomousDashboard();
        renderActiveChallengeWidget();
        updateTokenDisplay();
        loadReminderPreferences();

        if (elements.aiGenerateButton) {
            elements.aiGenerateButton.addEventListener('click', handleAIPlanGeneration);
        }
        if (elements.biometricSyncButton) {
            elements.biometricSyncButton.addEventListener('click', handleBiometricSync);
        }
        if (elements.dashboardModeSelector) {
            elements.dashboardModeSelector.addEventListener('change', handleModeSelection);
        }
        if (elements.addCustomHabitButton) {
            elements.addCustomHabitButton.addEventListener('click', addCustomHabit);
        }
        if (elements.pomodoroStartButton) {
            elements.pomodoroStartButton.addEventListener('click', startPomodoro);
        }
        if (elements.pomodoroPauseButton) {
            elements.pomodoroPauseButton.addEventListener('click', pausePomodoro);
        }
        if (elements.pomodoroResetButton) {
            elements.pomodoroResetButton.addEventListener('click', resetPomodoro);
        }
        if (elements.habitSearchInput) {
            elements.habitSearchInput.addEventListener('input', (event) => {
                state.searchQuery = event.target.value;
                renderAutonomousDashboard();
            });
        }
        if (elements.useGraceTokenButton) {
            elements.useGraceTokenButton.addEventListener('click', useGraceToken);
        }
        if (elements.exportButton) {
            elements.exportButton.addEventListener('click', exportCurrentDataset);
        }
        if (elements.importInput) {
            elements.importInput.addEventListener('change', (event) => {
                const [file] = event.target.files || [];
                importCurrentDataset(file);
                event.target.value = '';
            });
        }
        if (elements.filterNavigationBar) {
            elements.filterNavigationBar.addEventListener('click', (event) => {
                const button = event.target.closest('button[data-filter]');
                if (!button) {
                    return;
                }
                state.filter = button.dataset.filter;
                renderFilterNavigation();
                renderAutonomousDashboard();
            });
        }
        if (elements.presetBar) {
            elements.presetBar.addEventListener('click', (event) => {
                const presetButton = event.target.closest('button[data-preset]');
                if (!presetButton) {
                    return;
                }
                const key = presetButton.dataset.preset;
                if (key === 'new-challenge') {
                    if (elements.challengeName) elements.challengeName.focus();
                    return;
                }
                if (key === 'gym-routine') {
                    applyStudentPreset('daily-gym');
                    return;
                }
                if (key === 'study-session') {
                    applyStudentPreset('focused-study');
                    return;
                }
                applyStudentPreset(presetButton.dataset.preset);
            });
        }
        if (elements.habitList) {
            elements.habitList.addEventListener('change', (event) => {
                const checkbox = event.target.closest('input[data-action="toggle"]');
                if (checkbox) {
                    mutateTargetNodeState(checkbox.dataset.id);
                    return;
                }
                const subtaskCheckbox = event.target.closest('input[data-action="toggle-subtask"]');
                if (subtaskCheckbox) {
                    mutateSubtaskState(subtaskCheckbox.dataset.habitId, subtaskCheckbox.dataset.subtaskId, subtaskCheckbox.checked);
                }
            });
            elements.habitList.addEventListener('click', (event) => {
                const deleteButton = event.target.closest('button[data-action="delete"]');
                const editButton = event.target.closest('button[data-action="edit"]');
                if (deleteButton) {
                    removeSystemTask(deleteButton.dataset.id);
                }
                if (editButton) {
                    promptEditHabit(editButton.dataset.id);
                }
            });
        }
        if (elements.saveReminderButton) {
            elements.saveReminderButton.addEventListener('click', handleReminderSave);
        }

        if (elements.createChallengeButton) {
            elements.createChallengeButton.addEventListener('click', createChallengeFromForm);
        }

        document.body.addEventListener('pointerdown', () => {
            if (audioContext && audioContext.state === 'suspended') {
                audioContext.resume().catch(() => {});
            }
        }, { once: true });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeApp);
    } else {
        initializeApp();
    }
})();
