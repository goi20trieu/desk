document.addEventListener('DOMContentLoaded', () => {
    // --- CÁC BIẾN THAM CHIẾU & TRẠNG THÁI ---
    const sidebarToggle = document.getElementById('sidebar-toggle');
    const sidebarContent = document.getElementById('sidebar-content');
    const statusContainer = document.getElementById('module-status-container');
    const signalsFeed = document.getElementById('signals-feed');
    const totalCapitalInput = document.getElementById('total-capital');
    const undoNotification = document.getElementById('undo-notification');
    const undoButton = document.getElementById('undo-button');

    let dismissedSignalIds = new Set(JSON.parse(localStorage.getItem('dismissedSignalIds')) || []);
    let lastDismissedSignal = null;
    let undoTimeout = null;
    let allSignalsPool = [];

    // --- CẤU HÌNH ---
    const API_BASE_URL = 'https://goi20trieu.trycloudflare.com/';
    const REFRESH_INTERVAL = 15000;
    const ORACLE_IMAGES = ['image/kị sĩ.jpg', 'image/hải đăng.jpg', 'image/tàu biển.jpg', 'image/sư tử biển.jpg', 'image/hải âu.jpg', 'image/cá trích.jpg', 'image/cầu đôi.jpg', 'image/tháp cao.jpg'];

    // --- LOGIC KHỞI TẠO & SỰ KIỆN ---
    sidebarToggle.addEventListener('click', () => {
        sidebarToggle.classList.toggle('collapsed');
        sidebarContent.classList.toggle('collapsed');
    });

    totalCapitalInput.addEventListener('input', renderSignalsFromPool);

    undoButton.addEventListener('click', () => {
        if (lastDismissedSignal) {
            dismissedSignalIds.delete(lastDismissedSignal.id);
            localStorage.setItem('dismissedSignalIds', JSON.stringify(Array.from(dismissedSignalIds)));
            lastDismissedSignal = null;
            clearTimeout(undoTimeout);
            undoNotification.classList.remove('show');
            renderSignalsFromPool();
        }
    });

    // --- CÁC HÀM TIỆN ÍCH ---
    function createSignalId(signal) { return `${signal.symbol}-${signal.timestamp_utc}`; }
    
    function formatNumberForDisplay(num_str) {
        try {
            const num = parseFloat(num_str);
            if (isNaN(num)) return num_str;
            if (num >= 100) return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (num >= 1) return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
            return parseFloat(num.toPrecision(4));
        } catch (e) { return num_str; }
    }

    function calculatePositionSize(signal, totalCapital) {
        if (!totalCapital || totalCapital <= 0) return ['N/A', ''];
        const riskPerTrade = 0.015;
        const entry = parseFloat(signal.entry_price);
        const sl = parseFloat(signal.stop_loss);
        if (isNaN(entry) || isNaN(sl) || entry === sl) return ['Lỗi', ''];
        const riskAmount = totalCapital * riskPerTrade;
        const riskDistance = Math.abs(entry - sl);
        const positionSize = riskAmount / riskDistance;
        const coin = signal.symbol.replace('USDT', '');
        return [positionSize.toFixed(3), coin];
    }

    function formatTimestamp(utcString) {
        if (!utcString) return { date: 'N/A', time: '' };
        try {
            const date = new Date(utcString);
            const options = { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false };
            const formatter = new Intl.DateTimeFormat('vi-VN', options);
            const parts = formatter.formatToParts(date).reduce((acc, part) => ({...acc, [part.type]: part.value }), {});
            return { time: `${parts.hour}:${parts.minute}`, date: `${parts.day}/${parts.month}` };
        } catch (e) { return { date: utcString, time: '' }; }
    }

    function formatLastSeen(datetimeString) {
        if (!datetimeString || datetimeString === 'Chưa thấy') return { date: 'N/A', time: '' };
        const parts = datetimeString.split(' ');
        if (parts.length < 2) return { date: datetimeString, time: '' };
        const dateParts = parts[0].split('-');
        return { date: `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`, time: parts[1] };
    }

    // --- CÁC HÀM HIỂN THỊ DỮ LIỆU ---
    function displaySystemStatus(statusData) {
        statusContainer.innerHTML = '';
        if (!statusData) return;
        statusData.forEach(module => {
            const statusClass = module.status.toLowerCase();
            const lastSeen = formatLastSeen(module.last_seen);
            const card = document.createElement('div');
            card.className = 'module-card';
            // === SỬA LỖI BỐ CỤC: TÊN BÊN TRÁI, TRẠNG THÁI BÊN PHẢI ===
            card.innerHTML = `
                <div class="module-name">${module.module_name}</div>
                <div class="module-details">
                    <button class="module-status-button ${statusClass}">${statusClass}</button>
                    <div class="module-last-seen-date">${lastSeen.date}</div>
                    <div class="module-last-seen-time">${lastSeen.time}</div>
                </div>
            `;
            statusContainer.appendChild(card);
        });
    }

    function renderSignalsFromPool() {
        signalsFeed.innerHTML = '';
        const filteredSignals = allSignalsPool.filter(s => !dismissedSignalIds.has(createSignalId(s)));
        const top8Signals = filteredSignals.slice(0, 8);

        if (top8Signals.length === 0) {
            signalsFeed.innerHTML = '<p>Chưa có tín hiệu mới.</p>';
            return;
        }

        top8Signals.forEach((signal, index) => {
            signal.id = createSignalId(signal);
            const imageUrl = ORACLE_IMAGES[index % ORACLE_IMAGES.length];
            const isLong = parseFloat(signal.take_profit) > parseFloat(signal.entry_price);
            const directionClass = isLong ? 'long' : '';
            const [posSize, posUnit] = calculatePositionSize(signal, totalCapitalInput.value);
            const timestamp = formatTimestamp(signal.timestamp_utc);

            const container = document.createElement('div');
            container.className = 'oracle-card-container';
            container.innerHTML = `
                <div class="card-actions"><button class="delete-button">✖</button></div>
                <article class="oracle-card">
                    <div class="card-image-container">
                        <img src="${imageUrl}" alt="${signal.strategy}">
                        <div class="card-symbol-overlay"><h2 class="card-symbol">${signal.symbol.replace('USDT', ' / USDT')}</h2></div>
                    </div>
                    <div class="card-content">
                        <p class="card-strategy">"${signal.strategy}"</p>
                        <div class="card-main-data">
                            <div class="data-point"><span class="value ${directionClass}">${formatNumberForDisplay(signal.entry_price)}</span><span class="label">Entry Price</span></div>
                            <div class="data-point"><span class="value take-profit">${formatNumberForDisplay(signal.take_profit)}</span><span class="label">Take Profit</span></div>
                            <div class="data-point"><span class="value">${formatNumberForDisplay(signal.stop_loss)}</span><span class="label">Stoploss</span></div>
                        </div>
                        <div class="card-footer">
                            <div class="footer-item">
                                <span class="value">${posSize}</span>
                                <span class="label">${posUnit}</span>
                            </div>
                            <div class="footer-item">
                                <span class="sub-value ${directionClass}">${signal.confidence_score}</span>
                                <span class="label">Độ tin cậy</span>
                            </div>
                            <div class="footer-item">
                                <span class="value">${timestamp.time}</span>
                                <span class="label">${timestamp.date}</span>
                            </div>
                        </div>
                    </div>
                </article>`;
            signalsFeed.appendChild(container);

            const cardElement = container.querySelector('.oracle-card');
            const deleteButton = container.querySelector('.delete-button');
            let startX, currentX, isSwiping = false;

            cardElement.addEventListener('touchstart', e => { startX = e.touches[0].clientX; currentX = startX; isSwiping = true; cardElement.style.transition = 'none'; }, { passive: true });
            cardElement.addEventListener('touchmove', e => { if (!isSwiping) return; currentX = e.touches[0].clientX; const diff = currentX - startX; if (diff < 0) cardElement.style.transform = `translateX(${Math.max(diff, -80)}px)`; }, { passive: true });
            cardElement.addEventListener('touchend', () => { if (!isSwiping) return; isSwiping = false; cardElement.style.transition = 'transform 0.3s ease'; const diff = currentX - startX; cardElement.style.transform = (diff < -40) ? 'translateX(-80px)' : 'translateX(0)'; });
            deleteButton.addEventListener('click', () => {
                dismissedSignalIds.add(signal.id);
                localStorage.setItem('dismissedSignalIds', JSON.stringify(Array.from(dismissedSignalIds)));
                lastDismissedSignal = signal;
                renderSignalsFromPool();
                undoNotification.classList.add('show');
                clearTimeout(undoTimeout);
                undoTimeout = setTimeout(() => { undoNotification.classList.remove('show'); lastDismissedSignal = null; }, 5000);
            });
        });
    }

    async function fetchAndDisplayData() {
        try {
            const [statusResponse, signalsResponse] = await Promise.all([ fetch(`${API_BASE_URL}/api/status`), fetch(`${API_BASE_URL}/api/signals`) ]);
            if (!statusResponse.ok || !signalsResponse.ok) throw new Error('API request failed');
            
            const statusData = await statusResponse.json();
            // === SỬA LỖI CÚ PHÁP GỐC GÂY RA PHẢN ỨNG DÂY CHUYỀN ===
            const signalData = await signalsResponse.json();
            // ======================================================
            
            allSignalsPool = signalData.signals || [];
            
            displaySystemStatus(statusData);
            renderSignalsFromPool();
        } catch (error) {
            console.error('Lỗi khi lấy dữ liệu:', error);
            signalsFeed.innerHTML = '<p style="color:red;">Lỗi: Không thể kết nối đến backend.</p>';
        }
    }

    fetchAndDisplayData();
    setInterval(fetchAndDisplayData, REFRESH_INTERVAL);
});

