const { createFFmpeg, fetchFile } = FFmpeg;

let ffmpeg = null;
let ffmpegLoaded = false;
let loadingPromise = null;

const uploadArea = document.getElementById('uploadArea');
const uploadBtn = document.getElementById('uploadBtn');
const fileInput = document.getElementById('fileInput');
const uploadText = document.getElementById('uploadText');
const qualitySlider = document.getElementById('qualitySlider');
const qualityValue = document.getElementById('qualityValue');
const presetBtns = document.querySelectorAll('.preset-btn');
const statusEl = document.getElementById('statusEl');
const previewSection = document.getElementById('previewSection');
const originalPreview = document.getElementById('originalPreview');
const compressedPreview = document.getElementById('compressedPreview');
const originalSizeSpan = document.getElementById('originalSize');
const compressedSizeSpan = document.getElementById('compressedSize');
const sizeInfo = document.getElementById('sizeInfo');
const compressBtn = document.getElementById('compressBtn');
const downloadBtn = document.getElementById('downloadBtn');

let originalFile = null;
let originalUrl = null;
let compressedBlob = null;
let isCompressing = false;

function setStatus(msg, type = 'info') {
    statusEl.className = 'status show ' + type;
    const icons = {
        info: 'fa-circle-info',
        error: 'fa-circle-xmark',
        success: 'fa-circle-check',
        warning: 'fa-triangle-exclamation'
    };
    statusEl.innerHTML = `<i class="fas ${icons[type] || 'fa-circle-info'}"></i> ${msg}`;
}

function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

async function loadFFmpeg() {
    if (ffmpegLoaded) return true;
    if (loadingPromise) return loadingPromise;

    setStatus('Memuat engine kompresi... (pertama kali butuh 10-20 detik)', 'info');

    loadingPromise = (async () => {
        try {
            if (typeof FFmpeg === 'undefined' || typeof FFmpeg.createFFmpeg !== 'function') {
                throw new Error('Library FFmpeg gagal dimuat dari CDN. Periksa koneksi internet dan refresh halaman.');
            }

            ffmpeg = createFFmpeg({
                log: true,
                corePath: 'https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js',
                progress: ({ ratio }) => {
                    if (ratio > 0) {
                        const pct = Math.round(ratio * 100);
                        setStatus(`Mengompresi video... ${pct}%`, 'info');
                    }
                },
            });

            await ffmpeg.load();
            ffmpegLoaded = true;
            setStatus('Engine siap! Pilih video untuk mulai kompresi.', 'success');
            return true;

        } catch (error) {
            console.error('FFmpeg load error:', error);
            setStatus('Gagal memuat engine: ' + error.message, 'error');
            ffmpegLoaded = false;
            ffmpeg = null;
            return false;
        } finally {
            loadingPromise = null;
        }
    })();

    return loadingPromise;
}

function previewOriginal(file) {
    if (originalUrl) URL.revokeObjectURL(originalUrl);

    originalUrl = URL.createObjectURL(file);
    originalPreview.innerHTML = `<video controls><source src="${originalUrl}" type="${file.type}"></video>`;
    originalSizeSpan.textContent = formatBytes(file.size);

    previewSection.classList.add('show');
    compressBtn.disabled = false;
    uploadText.textContent = file.name.length > 30 ? file.name.slice(0, 27) + '...' : file.name;

    setStatus(`Video siap: ${formatBytes(file.size)}. Klik "Kompres Video" untuk mulai.`, 'info');
}

function updateQuality(value) {
    qualityValue.textContent = value + '%';
    qualitySlider.value = value;

    presetBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.value === String(value));
    });
}

async function compressVideo() {
    if (!originalFile || isCompressing) return;

    const loaded = await loadFFmpeg();
    if (!loaded) return;

    isCompressing = true;
    compressBtn.disabled = true;
    compressBtn.innerHTML = '<span class="spin"></span> Mengkompresi... (butuh waktu)';

    compressedPreview.innerHTML = `
        <div class="loading">
          <i class="fas fa-spinner fa-pulse"></i>
          <span>Sedang mengkompresi video..</span>
          <br><small style="font-size:10px">Proses bisa memakan waktu 1-3 menit</small>
        </div>
      `;
    compressedSizeSpan.textContent = 'Memproses...';
    sizeInfo.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Memproses video, mohon tunggu...';

    setStatus('Mengkompresi video.. Proses bisa memakan waktu 1-3 menit.', 'info');

    try {
        const quality = parseInt(qualitySlider.value);
        const crf = Math.min(51, Math.max(23, Math.round(51 - (quality / 100) * 28)));

        const inputName = 'input.mp4';
        const outputName = 'output.mp4';

        ffmpeg.FS('writeFile', inputName, await fetchFile(originalFile));

        await ffmpeg.run(
            '-i', inputName,
            '-c:v', 'libx264',
            '-crf', crf.toString(),
            '-preset', 'medium',
            '-c:a', 'aac',
            '-b:a', '128k',
            outputName
        );

        const outputData = ffmpeg.FS('readFile', outputName);
        compressedBlob = new Blob([outputData.buffer], { type: 'video/mp4' });

        const compressedUrl = URL.createObjectURL(compressedBlob);
        compressedPreview.innerHTML = `<video controls><source src="${compressedUrl}" type="video/mp4"></video>`;
        compressedSizeSpan.textContent = formatBytes(compressedBlob.size);

        const savedPercent = ((originalFile.size - compressedBlob.size) / originalFile.size * 100).toFixed(1);

        sizeInfo.innerHTML = `
          <i class="fas fa-chart-line"></i>
          Ukuran asli: ${formatBytes(originalFile.size)} → Kompresi: ${formatBytes(compressedBlob.size)}
          <strong style="color: var(--green)">(Hemat ${savedPercent}%)</strong>
        `;

        downloadBtn.disabled = false;
        setStatus(`Kompresi selesai! Ukuran berkurang ${savedPercent}%.`, 'success');

        try {
            ffmpeg.FS('unlink', inputName);
            ffmpeg.FS('unlink', outputName);
        } catch (_) { }

    } catch (error) {
        console.error('Compression error:', error);
        setStatus(`Error: ${error.message}. Coba video lain atau refresh halaman.`, 'error');
        compressedPreview.innerHTML = `
          <div class="loading">
            <i class="fas fa-exclamation-triangle"></i>
            <span>Gagal mengompresi</span>
            <br><small style="font-size:10px">${error.message}</small>
          </div>
        `;
    } finally {
        isCompressing = false;
        compressBtn.disabled = false;
        compressBtn.innerHTML = '<i class="fas fa-compress-alt"></i> Kompres Video';
    }
}

function downloadCompressed() {
    if (!compressedBlob) return;

    const a = document.createElement('a');
    const url = URL.createObjectURL(compressedBlob);
    a.href = url;
    a.download = `compressed_${Date.now()}.mp4`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    setStatus('Download dimulai!', 'success');
}

function handleFile(file) {
    if (!file || !file.type.startsWith('video/')) {
        setStatus('Mohon pilih file video (MP4, MOV, AVI, MKV).', 'error');
        return;
    }

    if (file.size > 500 * 1024 * 1024) {
        setStatus('Ukuran video maksimal 500MB.', 'error');
        return;
    }

    originalFile = file;
    compressedBlob = null;
    downloadBtn.disabled = true;

    previewOriginal(file);
}

uploadArea.addEventListener('click', () => fileInput.click());

uploadBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
        handleFile(e.target.files[0]);
        loadFFmpeg();
    }
});

uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('drag-over');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('drag-over');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFile(e.dataTransfer.files[0]);
        loadFFmpeg();
    }
});

qualitySlider.addEventListener('input', (e) => {
    updateQuality(e.target.value);
});

presetBtns.forEach(btn => {
    btn.addEventListener('click', () => updateQuality(btn.dataset.value));
});

compressBtn.addEventListener('click', compressVideo);
downloadBtn.addEventListener('click', downloadCompressed);

setTimeout(() => loadFFmpeg(), 2000);