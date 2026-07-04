(function () {
    const TELEMETRY_STORAGE_KEY = 'HABITFORGE_AI_ECOSYSTEM_DATA';
    const HEATMAP_STORAGE_KEY = 'HABITFORGE_AI_HEATMAP_DATA';
    const SHIELD_TOKENS_STORAGE_KEY = 'HABITFORGE_METRIC_SHIELD_TOKENS';

    const createDefaultTelemetryDataset = () => [
        {
            id: 'habit-001',
            name: 'Morning mobility reset',
            category: 'Wellness',
            difficulty: 'Scale-Up',
            completed: false,
            streak: 2,
            history: [],
            createdAt: '2026-06-23T08:00:00.000Z',
            isActive: true
        },
        {
            id: 'habit-002',
            name: 'Deep code sprint',
            category: 'Engineering',
            difficulty: 'Balanced',
            completed: false,
            streak: 4,
            history: [],
            createdAt: '2026-06-24T06:30:00.000Z',
            isActive: true
        },
        {
            id: 'habit-003',
            name: 'Study chapter review',
            category: 'Learning',
            difficulty: 'Adaptive-Low',
            completed: false,
            streak: 3,
            history: [],
            createdAt: '2026-06-22T09:15:00.000Z',
            isActive: true
        }
    ];

    const safeJSONParse = (rawValue, fallbackValue) => {
        try {
            return rawValue ? JSON.parse(rawValue) : fallbackValue;
        } catch (error) {
            console.warn('safeJSONParse failed:', error);
            return fallbackValue;
        }
    };

    const normalizeDifficulty = (value) => {
        const normalized = String(value || 'Balanced').trim();
        return ['Scale-Up', 'Balanced', 'Adaptive-Low'].includes(normalized) ? normalized : 'Balanced';
    };

    const normalizeTelemetryItem = (item) => ({
        id: item?.id || `habit-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        name: item?.name || 'Untitled habit',
        category: item?.category || 'General',
        difficulty: normalizeDifficulty(item?.difficulty),
        completed: Boolean(item?.completed),
        streak: Number.isFinite(Number(item?.streak)) ? Number(item.streak) : 0,
        history: Array.isArray(item?.history) ? item.history : [],
        createdAt: item?.createdAt || new Date().toISOString(),
        isActive: item?.isActive !== false
    });

    const normalizeHeatmapDataset = (value) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return {};
        }

        return Object.entries(value).reduce((accumulator, [entryKey, count]) => {
            const numericCount = Number(count);
            if (typeof entryKey === 'string' && Number.isFinite(numericCount) && numericCount >= 0) {
                accumulator[entryKey] = numericCount;
            }
            return accumulator;
        }, {});
    };

    const createMockHeatmapDataset = () => {
        const dataset = {};
        const today = new Date();
        const levels = [0, 1, 2, 3];

        for (let offset = 29; offset >= 0; offset -= 1) {
            const cursor = new Date(today);
            cursor.setDate(today.getDate() - offset);
            dataset[cursor.toISOString().slice(0, 10)] = levels[Math.floor(Math.random() * levels.length)];
        }

        return dataset;
    };

    const DatabasePersistencePipeline = {
        loadTelemetryDataset() {
            const rawPayload = localStorage.getItem(TELEMETRY_STORAGE_KEY);
            const parsedPayload = safeJSONParse(rawPayload, null);

            if (!Array.isArray(parsedPayload) || parsedPayload.length === 0) {
                const defaults = createDefaultTelemetryDataset();
                this.saveTelemetryDataset(defaults);
                return defaults;
            }

            return parsedPayload.map(normalizeTelemetryItem);
        },

        saveTelemetryDataset(dataset) {
            const normalizedDataset = Array.isArray(dataset)
                ? dataset.map(normalizeTelemetryItem)
                : createDefaultTelemetryDataset();

            try {
                localStorage.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(normalizedDataset));
            } catch (error) {
                console.error('DatabasePersistencePipeline.saveTelemetryDataset failed:', error);
            }

            return normalizedDataset;
        },

        loadHeatmapDataset() {
            const rawPayload = localStorage.getItem(HEATMAP_STORAGE_KEY);
            const parsedPayload = safeJSONParse(rawPayload, null);

            if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) {
                const fallbackMap = createMockHeatmapDataset();
                this.saveHeatmapDataset(fallbackMap);
                return fallbackMap;
            }

            return normalizeHeatmapDataset(parsedPayload);
        },

        saveHeatmapDataset(dataset) {
            const normalizedDataset = normalizeHeatmapDataset(dataset);
            try {
                localStorage.setItem(HEATMAP_STORAGE_KEY, JSON.stringify(normalizedDataset));
            } catch (error) {
                console.error('DatabasePersistencePipeline.saveHeatmapDataset failed:', error);
            }
            return normalizedDataset;
        },

        loadShieldTokens() {
            const rawValue = localStorage.getItem(SHIELD_TOKENS_STORAGE_KEY);
            const numericValue = Number(rawValue);
            if (!Number.isFinite(numericValue) || numericValue < 0) {
                this.saveShieldTokens(3);
                return 3;
            }
            return numericValue;
        },

        saveShieldTokens(count) {
            const safeCount = Number.isFinite(Number(count)) ? Math.max(0, Number(count)) : 0;
            localStorage.setItem(SHIELD_TOKENS_STORAGE_KEY, String(safeCount));
            return safeCount;
        }
    };

    window.DatabasePersistencePipeline = DatabasePersistencePipeline;
    window.StorageEngine = DatabasePersistencePipeline;
})();
