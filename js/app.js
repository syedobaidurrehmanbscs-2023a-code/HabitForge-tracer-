(function () {
    const database = window.DatabasePersistencePipeline || window.StorageEngine;
    const state = {
        telemetry: [],
        historyMap: {},
        shieldTokens: 3,
        filter: 'all',
        climateContext: 'Balanced',
        climateMessage: 'Adaptive systems are balanced and ready.'
    };

    let audioContext = null;
    let reminderIntervalId = null;
    let reminderEnabled = false;
    let reminderTimeValue = '';

    const reminderEnabledKey = 'habitforge_reminder_enabled';
    const reminderTimeKey = 'habitforge_reminder_time';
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
        if (state.filter === 'pending') {
            return state.telemetry.filter((habit) => !habit.completed);
        }
        if (state.filter === 'completed') {
            return state.telemetry.filter((habit) => habit.completed);
        }
        return state.telemetry;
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
        if (!database) {
            return;
        }
        state.telemetry = database.saveTelemetryDataset ? database.saveTelemetryDataset(state.telemetry) : state.telemetry;
        state.historyMap = database.saveHeatmapDataset ? database.saveHeatmapDataset(state.historyMap) : state.historyMap;
        if (database.saveShieldTokens) {
            database.saveShieldTokens(state.shieldTokens);
        }
    };

    const setCoachFeedback = (message) => {
        if (elements.coachFeedback) {
            elements.coachFeedback.textContent = message;
        }
    };

    const showToast = (message) => {
        setCoachFeedback(message);
    };

    const updateProgressUI = () => {
        const metrics = getCompletionMetrics();
        if (elements.progressText) {
            elements.progressText.textContent = `${metrics.rate}%`;
        }
        if (elements.progressFill) {
            elements.progressFill.style.width = `${metrics.rate}%`;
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
            { key: 'pending', label: 'Pending' },
            { key: 'completed', label: 'Completed' }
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
            item.innerHTML = `
                <div class="habit-intelligence-card-header">
                    <div>
                        <strong>${sanitize(habit.name)}</strong>
                        <p class="meta-text">${sanitize(habit.category)}</p>
                    </div>
                    <span class="quest-badge" data-difficulty="${sanitize(displayDifficulty)}">
                        <span class="difficulty-dot" data-difficulty="${sanitize(displayDifficulty)}"></span>
                        ${sanitize(displayDifficulty)}
                    </span>
                </div>
                <div class="task-footer">
                    <span class="task-meta">Streak ${sanitize(habit.streak)} • ${habit.completed ? 'Protected' : 'Pending'}</span>
                    <div class="task-actions">
                        <label class="task-check">
                            <input type="checkbox" data-action="toggle" data-id="${sanitize(habit.id)}" ${habit.completed ? 'checked' : ''}>
                            <span>${habit.completed ? 'Completed' : 'Complete'}</span>
                        </label>
                    </div>
                </div>
            `;
            fragment.appendChild(item);
        });

        elements.habitList.appendChild(fragment);
        updateProgressUI();
        updateTokenDisplay();
        renderHeatmap();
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

    const mutateTargetNodeState = (recordId) => {
        const targetHabit = state.telemetry.find((habit) => habit.id === recordId);
        if (!targetHabit) {
            return;
        }
        const todayKey = getTodayKey();
        const historySet = new Set(Array.isArray(targetHabit.history) ? targetHabit.history : []);
        const nextCompleted = !targetHabit.completed;
        if (nextCompleted) {
            historySet.add(todayKey);
        } else {
            historySet.delete(todayKey);
        }
        const nextHistory = Array.from(historySet).sort();
        targetHabit.completed = nextCompleted;
        targetHabit.history = nextHistory;
        targetHabit.streak = calculateStreak(nextHistory);
        if (nextCompleted) {
            state.historyMap[todayKey] = (Number(state.historyMap[todayKey]) || 0) + 1;
            triggerRandomRewardSystem();
        }
        persistState();
        renderAutonomousDashboard();
    };

    const addHabitsFromIntent = (intentText) => {
        const anchors = [
            { keyword: 'weight', name: 'Weight training circuit', category: 'Fitness', difficulty: 'Scale-Up' },
            { keyword: 'exercise', name: 'Exercise mobility block', category: 'Wellness', difficulty: 'Balanced' },
            { keyword: 'code', name: 'Deep code sprint', category: 'Engineering', difficulty: 'Balanced' },
            { keyword: 'study', name: 'Focused study sprint', category: 'Learning', difficulty: 'Adaptive-Low' },
            { keyword: 'read', name: 'Read a focused chapter', category: 'Learning', difficulty: 'Adaptive-Low' },
            { keyword: 'meditate', name: 'Meditation reset', category: 'Mindset', difficulty: 'Adaptive-Low' }
        ];

        const matchedAnchors = anchors.filter((anchor) => intentText.toLowerCase().includes(anchor.keyword));
        if (matchedAnchors.length === 0) {
            showToast('No explicit coaching anchors were detected. Try including exercise, code, study, read, meditate, or weight.');
            return;
        }

        matchedAnchors.forEach((anchor) => {
            const newHabit = {
                id: createHabitId(),
                name: anchor.name,
                category: anchor.category,
                difficulty: anchor.difficulty,
                completed: true,
                streak: 1,
                history: [getTodayKey()],
                createdAt: new Date().toISOString(),
                isActive: true
            };
            state.telemetry.unshift(newHabit);
            state.historyMap[getTodayKey()] = (Number(state.historyMap[getTodayKey()]) || 0) + 1;
        });

        persistState();
        renderAutonomousDashboard();
        showToast(`AI plan injected ${matchedAnchors.length} adaptive task(s).`);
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
            elements.syncStatus.textContent = 'Syncing with Apple Health / Samsung Health...';
        }
        window.setTimeout(() => {
            if (elements.syncStatus) {
                elements.syncStatus.textContent = 'Wearables synced and metrics updated.';
            }
            showToast('Biometric sync completed. Recovery metrics are now aligned.');
        }, 1200);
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

        initializeContextSensorEngine();
        renderFilterNavigation();
        renderAutonomousDashboard();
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
        if (elements.habitList) {
            elements.habitList.addEventListener('change', (event) => {
                const checkbox = event.target.closest('input[data-action="toggle"]');
                if (checkbox) {
                    mutateTargetNodeState(checkbox.dataset.id);
                }
            });
        }
        if (elements.saveReminderButton) {
            elements.saveReminderButton.addEventListener('click', handleReminderSave);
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
