/**
 * DARK FLAPPY - Ana Oyun Dosyası
 * State tabanlı, modüler ES6 yapısı
 * Jumpscare ve Particle System içerir
 */

// =============================================
// GAME CONFIG - Tüm oyun değişkenleri burada
// =============================================
const GameConfig = {
    // Canvas referansları
    canvas: null,
    ctx: null,

    // Oyun boyutları
    width: 0,
    height: 0,

    // State durumu
    currentState: 'BOOT',
    states: ['BOOT', 'MENU', 'PLAY', 'GAMEOVER'],

    // Oyuncu ayarları - Kolaylaştırılmış
    player: {
        x: 0, y: 0,
        width: 40, height: 40,
        velocityY: 0,
        gravity: 0.4,        // Düşürüldü (daha yavaş düşüş)
        jumpStrength: -10,   // Hafifletildi (daha kontrollü)
        rotation: 0
    },

    // Engel ayarları - Kolaylaştırılmış
    obstacles: [],
    obstacleTimer: 0,
    obstacleInterval: 150,   // Daha seyrek engel
    baseGap: 320,            // Çok geniş geçiş
    minGap: 240,             // Minimum gap çok geniş

    // Zorluk ayarları - Kolaylaştırılmış
    score: 0,
    scrollSpeed: 2.5,         // Daha yavaş
    baseScrollSpeed: 2.5,
    difficultyMultiplier: 1.05, // Zorluk artışı yavaşlatıldı

    // Oyun başlangıç durumu
    gameStarted: false,       // İlk zıplamayı bekle

    // Parçacık sistemi
    particles: [],
    maxParticles: 100,

    // Mouse pozisyonu
    mouse: { x: 0, y: 0 },

    // Input durumu
    input: { jump: false, jumpPressed: false },

    // Ses sistemi
    audioContext: null,
    jumpscareBuffer: null,
    audioLoaded: false,

    // Jumpscare durumu
    jumpscareActive: false,

    // Seçilen oyuncu ve jumpscare resimleri
    selectedPlayer: null,
    jumpscareImages: {
        mert: 'mert.jpeg',
        onur: 'onur.jpeg',
        amir: 'amir.jpeg',
        mehmet: 'mehmet.jpeg'
    },

    // Delta time
    lastTime: 0,
    deltaTime: 0
};

// =============================================
// AUDIO MANAGER - Web Audio API
// =============================================
class AudioManager {
    constructor() {
        this.context = null;
        this.jumpscareBuffer = null;
        this.initialized = false;
    }

    // Audio context başlat
    async init() {
        try {
            this.context = new (window.AudioContext || window.webkitAudioContext)();
            await this.loadJumpscareSound();
            this.initialized = true;
            console.log('Audio sistemi hazır');
        } catch (e) {
            console.warn('Audio yüklenemedi:', e);
        }
    }

    // Jumpscare sesi oluştur (procedural)
    async loadJumpscareSound() {
        const duration = 0.8;
        const sampleRate = this.context.sampleRate;
        const buffer = this.context.createBuffer(2, sampleRate * duration, sampleRate);

        for (let ch = 0; ch < 2; ch++) {
            const data = buffer.getChannelData(ch);
            for (let i = 0; i < data.length; i++) {
                const t = i / sampleRate;
                // Distorsiyonlu çığlık efekti
                const freq = 800 + Math.sin(t * 50) * 400;
                const wave = Math.sin(2 * Math.PI * freq * t);
                const noise = (Math.random() * 2 - 1) * 0.3;
                const envelope = Math.exp(-t * 3);
                data[i] = (wave * 0.7 + noise) * envelope * 0.9;
            }
        }
        this.jumpscareBuffer = buffer;
    }

    // Jumpscare sesini çal
    playJumpscare() {
        if (!this.initialized || !this.jumpscareBuffer) return;

        try {
            if (this.context.state === 'suspended') {
                this.context.resume();
            }

            const source = this.context.createBufferSource();
            const gainNode = this.context.createGain();

            source.buffer = this.jumpscareBuffer;
            gainNode.gain.value = 1.0;

            source.connect(gainNode);
            gainNode.connect(this.context.destination);
            source.start(0);
        } catch (e) {
            console.warn('Ses çalınamadı:', e);
        }
    }
}

// =============================================
// PARTICLE SYSTEM - Yıldız Efektleri
// =============================================
class Particle {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.vx = (Math.random() - 0.5) * 4;
        this.vy = (Math.random() - 0.5) * 4;
        this.life = 1.0;
        this.decay = 0.02 + Math.random() * 0.02;
        this.size = 2 + Math.random() * 4;
        this.hue = 260 + Math.random() * 60; // Mor-mavi tonları
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.life -= this.decay;
        this.size *= 0.98;
    }

    draw(ctx) {
        if (this.life <= 0) return;

        ctx.save();
        ctx.globalAlpha = this.life;
        ctx.fillStyle = `hsl(${this.hue}, 100%, 70%)`;
        ctx.shadowColor = `hsl(${this.hue}, 100%, 50%)`;
        ctx.shadowBlur = 15;

        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    isDead() {
        return this.life <= 0;
    }
}

class ParticleSystem {
    constructor() {
        this.particles = [];
    }

    emit(x, y, count = 3) {
        for (let i = 0; i < count; i++) {
            if (this.particles.length < GameConfig.maxParticles) {
                this.particles.push(new Particle(x, y));
            }
        }
    }

    update() {
        this.particles.forEach(p => p.update());
        this.particles = this.particles.filter(p => !p.isDead());
    }

    draw(ctx) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.particles.forEach(p => p.draw(ctx));
        ctx.restore();
    }
}

// =============================================
// OBSTACLE CLASS - Dikenli Dallar
// =============================================
class Obstacle {
    constructor(x, gapY, gapSize) {
        this.x = x;
        this.width = 80;
        this.gapY = gapY;
        this.gapSize = gapSize;
        this.passed = false;
        this.pulsePhase = Math.random() * Math.PI * 2;
        this.spikes = this.generateSpikes();
    }

    generateSpikes() {
        const spikes = [];
        const count = 5 + Math.floor(Math.random() * 5);
        for (let i = 0; i < count; i++) {
            spikes.push({
                offset: Math.random() * this.width,
                length: 10 + Math.random() * 20,
                angle: (Math.random() - 0.5) * 0.5
            });
        }
        return spikes;
    }

    update() {
        this.x -= GameConfig.scrollSpeed;
        this.pulsePhase += 0.05;
    }

    draw(ctx) {
        const pulse = 1 + Math.sin(this.pulsePhase) * 0.1;
        const topHeight = this.gapY;
        const bottomY = this.gapY + this.gapSize;
        const bottomHeight = GameConfig.height - bottomY;

        // Gradient renk
        const gradient = ctx.createLinearGradient(this.x, 0, this.x + this.width, 0);
        gradient.addColorStop(0, '#1a0a2e');
        gradient.addColorStop(0.5, '#3d1a5c');
        gradient.addColorStop(1, '#1a0a2e');

        ctx.save();
        ctx.fillStyle = gradient;
        ctx.shadowColor = '#7c4dff';
        ctx.shadowBlur = 20 * pulse;

        // Üst dal
        this.drawTentacle(ctx, this.x, 0, this.width * pulse, topHeight * pulse, true);

        // Alt dal
        this.drawTentacle(ctx, this.x, bottomY, this.width * pulse, bottomHeight * pulse, false);

        ctx.restore();
    }

    drawTentacle(ctx, x, y, width, height, fromTop) {
        ctx.beginPath();

        if (fromTop) {
            ctx.moveTo(x, y);
            ctx.lineTo(x + width, y);
            ctx.quadraticCurveTo(x + width * 0.8, y + height * 0.7, x + width * 0.5, y + height);
            ctx.quadraticCurveTo(x + width * 0.2, y + height * 0.7, x, y);
        } else {
            ctx.moveTo(x, y + height);
            ctx.lineTo(x + width, y + height);
            ctx.quadraticCurveTo(x + width * 0.8, y + height * 0.3, x + width * 0.5, y);
            ctx.quadraticCurveTo(x + width * 0.2, y + height * 0.3, x, y + height);
        }

        ctx.closePath();
        ctx.fill();

        // Dikenler
        ctx.fillStyle = '#ff1744';
        this.spikes.forEach(spike => {
            const spikeX = x + spike.offset;
            const spikeY = fromTop ? y + height * 0.8 : y + height * 0.2;

            ctx.save();
            ctx.translate(spikeX, spikeY);
            ctx.rotate(spike.angle + (fromTop ? Math.PI : 0));

            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(-4, spike.length);
            ctx.lineTo(4, spike.length);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        });
    }

    // AABB Collision
    checkCollision(player) {
        const p = player;
        const topHeight = this.gapY;
        const bottomY = this.gapY + this.gapSize;

        // Üst engel kontrolü
        if (p.x + p.width > this.x && p.x < this.x + this.width) {
            if (p.y < topHeight) return true;
            if (p.y + p.height > bottomY) return true;
        }

        return false;
    }

    isOffScreen() {
        return this.x + this.width < 0;
    }
}

// Global instances
const audioManager = new AudioManager();
const particleSystem = new ParticleSystem();

// =============================================
// STATE MACHINE
// =============================================
const States = {
    BOOT: {
        init() {
            console.log('BOOT state başladı');
            // Audio başarısız olsa bile MENU'ye geç
            audioManager.init()
                .then(() => {
                    console.log('Audio yüklendi, MENU\'ye geçiliyor');
                    setTimeout(() => changeState('MENU'), 300);
                })
                .catch((err) => {
                    console.warn('Audio yüklenemedi ama devam ediliyor:', err);
                    setTimeout(() => changeState('MENU'), 300);
                })
                .finally(() => {
                    // Eğer hala BOOT'ta kaldıysa zorla geç
                    setTimeout(() => {
                        if (GameConfig.currentState === 'BOOT') {
                            console.log('Zorla MENU\'ye geçiliyor');
                            changeState('MENU');
                        }
                    }, 1000);
                });
        },
        update() { },
        draw(ctx) {
            ctx.fillStyle = '#0a0a0f';
            ctx.fillRect(0, 0, GameConfig.width, GameConfig.height);
        }
    },

    MENU: {
        init() {
            console.log('MENU state başladı');
            document.getElementById('loading-screen').classList.add('hidden');
            document.getElementById('menu-screen').classList.remove('hidden');
            document.getElementById('gameover-screen').classList.add('hidden');
            document.getElementById('score-display').classList.add('hidden');
        },
        update() {
            // Mouse takip eden parçacıklar
            particleSystem.emit(GameConfig.mouse.x, GameConfig.mouse.y, 2);
            particleSystem.update();
        },
        draw(ctx) {
            ctx.fillStyle = '#0a0a0f';
            ctx.fillRect(0, 0, GameConfig.width, GameConfig.height);

            // Arka plan yıldızları
            drawBackgroundStars(ctx);

            // Parçacıklar
            particleSystem.draw(ctx);
        }
    },

    PLAY: {
        init() {
            console.log('PLAY state başladı');
            document.getElementById('menu-screen').classList.add('hidden');
            document.getElementById('gameover-screen').classList.add('hidden');
            document.getElementById('score-display').classList.remove('hidden');

            // Oyunu sıfırla
            GameConfig.score = 0;
            GameConfig.scrollSpeed = GameConfig.baseScrollSpeed;
            GameConfig.obstacles = [];
            GameConfig.obstacleTimer = 0;
            GameConfig.gameStarted = false;  // İlk zıplamayı bekle

            // Oyuncuyu başlat - ortada bekle
            GameConfig.player.x = GameConfig.width * 0.2;
            GameConfig.player.y = GameConfig.height / 2;
            GameConfig.player.velocityY = 0;
            GameConfig.player.rotation = 0;

            updateScoreDisplay();
        },
        update() {
            const p = GameConfig.player;

            // İlk zıplamayı bekle - oyun henüz başlamadı
            if (!GameConfig.gameStarted) {
                // Hafif yukarı-aşağı salınım (bekleme animasyonu)
                p.y = GameConfig.height / 2 + Math.sin(Date.now() * 0.003) * 10;

                // İlk input geldiğinde oyunu başlat
                if (GameConfig.input.jump) {
                    GameConfig.gameStarted = true;
                    p.velocityY = p.jumpStrength;
                    GameConfig.input.jumpPressed = true;
                }

                particleSystem.update();
                return; // Oyun henüz başlamadı, diğer mantığı çalıştırma
            }

            // Yerçekimi
            p.velocityY += p.gravity;
            p.y += p.velocityY;

            // Zıplama
            if (GameConfig.input.jump && !GameConfig.input.jumpPressed) {
                p.velocityY = p.jumpStrength;
                GameConfig.input.jumpPressed = true;
            }

            // Rotasyon
            p.rotation = Math.min(Math.max(p.velocityY * 0.1, -0.5), 0.5);

            // Engel oluşturma
            GameConfig.obstacleTimer++;
            if (GameConfig.obstacleTimer >= GameConfig.obstacleInterval) {
                GameConfig.obstacleTimer = 0;
                spawnObstacle();
            }

            // Engelleri güncelle
            GameConfig.obstacles.forEach(obs => {
                obs.update();

                // Skor kontrolü
                if (!obs.passed && obs.x + obs.width < p.x) {
                    obs.passed = true;
                    GameConfig.score++;
                    updateScoreDisplay();
                    checkDifficulty();
                }

                // Çarpışma kontrolü
                if (obs.checkCollision(p)) {
                    triggerJumpscare();
                }
            });

            // Ekran dışı engelleri temizle
            GameConfig.obstacles = GameConfig.obstacles.filter(o => !o.isOffScreen());

            // Ekran sınırı kontrolü
            if (p.y < 0 || p.y + p.height > GameConfig.height) {
                triggerJumpscare();
            }

            // Parçacık efektleri
            if (Math.random() < 0.3) {
                particleSystem.emit(p.x, p.y + p.height / 2, 1);
            }
            particleSystem.update();
        },
        draw(ctx) {
            ctx.fillStyle = '#0a0a0f';
            ctx.fillRect(0, 0, GameConfig.width, GameConfig.height);

            drawBackgroundStars(ctx);

            // Engelleri çiz
            GameConfig.obstacles.forEach(obs => obs.draw(ctx));

            // Oyuncuyu çiz
            drawPlayer(ctx);

            // Parçacıklar
            particleSystem.draw(ctx);
        }
    },

    GAMEOVER: {
        init() {
            console.log('GAMEOVER state başladı');
            document.getElementById('score-display').classList.add('hidden');

            // Jumpscare bitince göster
            setTimeout(() => {
                document.getElementById('jumpscare-overlay').classList.add('hidden');
                document.getElementById('gameover-screen').classList.remove('hidden');
                document.getElementById('final-score-value').textContent = GameConfig.score;
            }, 600);
        },
        update() {
            particleSystem.update();
        },
        draw(ctx) {
            ctx.fillStyle = '#0a0a0f';
            ctx.fillRect(0, 0, GameConfig.width, GameConfig.height);
        }
    }
};

// =============================================
// YARDIMCI FONKSİYONLAR
// =============================================

// State değiştir
function changeState(newState) {
    if (GameConfig.jumpscareActive) return;
    GameConfig.currentState = newState;
    States[newState].init();
}

// Arka plan yıldızları
const bgStars = [];
function initBackgroundStars() {
    for (let i = 0; i < 100; i++) {
        bgStars.push({
            x: Math.random() * GameConfig.width,
            y: Math.random() * GameConfig.height,
            size: Math.random() * 2,
            alpha: Math.random()
        });
    }
}

function drawBackgroundStars(ctx) {
    ctx.fillStyle = '#fff';
    bgStars.forEach(star => {
        star.alpha = 0.3 + Math.sin(Date.now() * 0.001 + star.x) * 0.3;
        ctx.globalAlpha = star.alpha;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.globalAlpha = 1;
}

// Oyuncuyu çiz
function drawPlayer(ctx) {
    const p = GameConfig.player;

    ctx.save();
    ctx.translate(p.x + p.width / 2, p.y + p.height / 2);
    ctx.rotate(p.rotation);

    // Glow efekti
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 20;

    // Ana gövde
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, p.width / 2);
    gradient.addColorStop(0, '#00e5ff');
    gradient.addColorStop(1, '#0077b6');

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, p.width / 2, 0, Math.PI * 2);
    ctx.fill();

    // Göz
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(8, -5, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(10, -5, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

// Engel oluştur
function spawnObstacle() {
    const minY = 100;
    const maxY = GameConfig.height - GameConfig.baseGap - 100;
    const gapY = minY + Math.random() * (maxY - minY);

    // Gap size skorla yavaşça daralır
    const gapReduction = Math.min(GameConfig.score * 1, GameConfig.baseGap - GameConfig.minGap);
    const gapSize = GameConfig.baseGap - gapReduction;

    GameConfig.obstacles.push(new Obstacle(GameConfig.width, gapY, gapSize));
}

// Zorluk kontrolü
function checkDifficulty() {
    if (GameConfig.score % 5 === 0) {
        GameConfig.scrollSpeed *= GameConfig.difficultyMultiplier;
        console.log('Zorluk arttı! Hız:', GameConfig.scrollSpeed.toFixed(2));
    }
}

// Skor güncelle
function updateScoreDisplay() {
    document.getElementById('current-score').textContent = GameConfig.score;
}

// JUMPSCARE!
function triggerJumpscare() {
    if (GameConfig.jumpscareActive) return;
    GameConfig.jumpscareActive = true;

    // Ses çal
    audioManager.playJumpscare();

    // Görsel efektler
    const overlay = document.getElementById('jumpscare-overlay');
    const scareImg = document.getElementById('scare-image');

    // Seçilen oyuncuya özel resim
    const player = GameConfig.selectedPlayer;
    const imagePath = GameConfig.jumpscareImages[player];

    if (imagePath) {
        // Kişiye özel resim varsa onu göster
        scareImg.style.background = `url('${imagePath}') center/cover no-repeat, #000`;
    } else {
        // Resim yoksa varsayılan gradient
        scareImg.style.background = `
            radial-gradient(ellipse at 50% 40%, #ff0000 0%, #000 50%),
            radial-gradient(circle at 35% 35%, #fff 2%, transparent 3%),
            radial-gradient(circle at 65% 35%, #fff 2%, transparent 3%),
            linear-gradient(to bottom, #1a0000, #000)
        `;
    }

    overlay.classList.remove('hidden');

    setTimeout(() => {
        GameConfig.jumpscareActive = false;
        changeState('GAMEOVER');
    }, 600);
}

// =============================================
// OYUN DÖNGÜSÜ
// =============================================
function gameLoop(timestamp) {
    // Delta time hesapla
    GameConfig.deltaTime = timestamp - GameConfig.lastTime;
    GameConfig.lastTime = timestamp;

    // Mevcut state'i güncelle ve çiz
    const state = States[GameConfig.currentState];
    if (state) {
        state.update();
        state.draw(GameConfig.ctx);
    }

    requestAnimationFrame(gameLoop);
}

// =============================================
// BAŞLATMA
// =============================================
function init() {
    // Canvas ayarla
    GameConfig.canvas = document.getElementById('gameCanvas');
    GameConfig.ctx = GameConfig.canvas.getContext('2d');

    // Boyutları ayarla
    function resize() {
        GameConfig.width = window.innerWidth;
        GameConfig.height = window.innerHeight;
        GameConfig.canvas.width = GameConfig.width;
        GameConfig.canvas.height = GameConfig.height;

        if (bgStars.length === 0) initBackgroundStars();
    }

    resize();
    window.addEventListener('resize', resize);

    // Mouse takibi
    window.addEventListener('mousemove', (e) => {
        GameConfig.mouse.x = e.clientX;
        GameConfig.mouse.y = e.clientY;
    });

    // Input olayları
    const jumpHandler = () => {
        GameConfig.input.jump = true;
    };

    const releaseHandler = () => {
        GameConfig.input.jump = false;
        GameConfig.input.jumpPressed = false;
    };

    window.addEventListener('keydown', (e) => {
        if (e.code === 'Space') {
            e.preventDefault();
            jumpHandler();
        }
    });

    window.addEventListener('keyup', (e) => {
        if (e.code === 'Space') releaseHandler();
    });

    window.addEventListener('mousedown', jumpHandler);
    window.addEventListener('mouseup', releaseHandler);
    window.addEventListener('touchstart', jumpHandler);
    window.addEventListener('touchend', releaseHandler);

    // Buton olayları - 4 oyuncu butonu
    document.querySelectorAll('.player-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            // Seçilen oyuncuyu kaydet
            GameConfig.selectedPlayer = btn.dataset.player;
            console.log('Seçilen oyuncu:', GameConfig.selectedPlayer);
            changeState('PLAY');
        });
    });

    document.getElementById('restart-button').addEventListener('click', () => {
        changeState('PLAY');
    });

    document.getElementById('change-player-button').addEventListener('click', () => {
        changeState('MENU');
    });

    // Oyunu başlat
    changeState('BOOT');
    requestAnimationFrame(gameLoop);
}

// DOM hazır olunca başlat
document.addEventListener('DOMContentLoaded', init);
