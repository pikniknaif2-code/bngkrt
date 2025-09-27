// Jalankan Playwright codegen dan simpan hasil ke file
// Usage: node tools/codegen.js [url] [output.js]

const { spawn } = require('child_process');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');

const url = process.argv[2] || 'https://portarajawalielastis.com/login';
const output = process.argv[3] || 'playwright-script.js';

console.log(chalk.blue(`Memulai Playwright codegen untuk: ${url}`));
console.log(chalk.yellow(`Aksi browser akan dicatat ke: ${output}`));

const child = spawn('npx', ['playwright', 'codegen', url, '--output', output], {
    stdio: 'inherit',
    shell: true
});

child.on('exit', (code) => {
    if (code === 0) {
        console.log(chalk.green(`✅ Selesai. Script tersimpan di ${output}`));
        // Konversi hasil codegen ke format runnable + random user-agent
        try {
            let content = fs.readFileSync(output, 'utf8');
            // Hapus baris import dan blok test
            content = content.replace(/import\s+\{[^}]+\}\s+from\s+'@playwright\/test';/g, '');
            // Ambil isi blok test jika ada
            const match = content.match(/test\('[^']*', async \(\{ page \} \) => \{([\s\S]*?)\}\);/);
            let body = '';
            if (match) {
                body = match[1].trim();
            } else {
                // Jika tidak ada blok test, ambil semua baris yang mengandung 'page.'
                body = content.split('\n').filter(l => l.includes('page.')).map(l => l.trim()).join('\n');
            }
            // Sempurnakan komentar otomatis di setiap baris
            const commentify = (line) => {
                const l = line.trim();
                if (!l) return '';
                if (l.startsWith('//')) return l; // komentar asli
                if (l.includes('.goto(')) return `// Buka halaman: ${l}\n  ${l}`;
                if (l.includes('.click(')) return `// Klik: ${l}\n  ${l}`;
                if (l.includes('.fill(')) return `// Isi: ${l}\n  ${l}`;
                if (l.includes('.check(')) return `// Centang: ${l}\n  ${l}`;
                if (l.includes('.selectOption(')) return `// Pilih opsi: ${l}\n  ${l}`;
                if (l.includes('.waitForEvent(')) return `// Tunggu event: ${l}\n  ${l}`;
                if (l.includes('.press(')) return `// Tekan tombol: ${l}\n  ${l}`;
                if (l.includes('.type(')) return `// Ketik: ${l}\n  ${l}`;
                if (l.includes('.dblclick(')) return `// Double klik: ${l}\n  ${l}`;
                if (l.includes('.hover(')) return `// Hover: ${l}\n  ${l}`;
                if (l.includes('.waitForSelector(')) return `// Tunggu selector: ${l}\n  ${l}`;
                if (l.includes('.waitForTimeout(')) return `// Delay: ${l}\n  ${l}`;
                if (l.includes('.screenshot(')) return `// Screenshot: ${l}\n  ${l}`;
                if (l.includes('.evaluate(')) return `// Evaluate JS: ${l}\n  ${l}`;
                if (l.includes('.setViewportSize(')) return `// Set viewport: ${l}\n  ${l}`;
                if (l.includes('.isVisible(')) return `// Cek visibilitas: ${l}\n  ${l}`;
                if (l.includes('.isHidden(')) return `// Cek hidden: ${l}\n  ${l}`;
                if (l.includes('.textContent(')) return `// Ambil text: ${l}\n  ${l}`;
                if (l.includes('.innerHTML(')) return `// Ambil HTML: ${l}\n  ${l}`;
                if (l.includes('.url(')) return `// Ambil URL: ${l}\n  ${l}`;
                if (l.includes('.title(')) return `// Ambil title: ${l}\n  ${l}`;
                if (l.includes('console.log')) return `// Log: ${l}\n  ${l}`;
                // Baris lain tetap dicatat
                return `// Baris lain: ${l}\n  ${l}`;
            };
            body = body.split('\n').map(commentify).filter(Boolean).join('\n');
            // Tambahkan try-catch pada event download
            body = body.replace(/const downloadPromise = page\.waitForEvent\('download'\);([\s\S]*?)const download = await downloadPromise;/g,
                `// Tunggu event download\n  let download;\n  try {\n    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });$1download = await downloadPromise;\n    console.log('✅ File download dimulai:', await download.suggestedFilename());\n  } catch (err) {\n    console.error('❌ Tidak ada file yang didownload dalam 30 detik:', err.message);\n  }`);
            // Buat template runnable tanpa browser.close agar browser tetap terbuka
            const runnable = `const { chromium } = require('playwright');\nconst UserAgent = require('user-agents');\n\n(async () => {\n  const browser = await chromium.launch({ headless: false });\n  const context = await browser.newContext({\n    userAgent: new UserAgent().toString()\n  });\n  const page = await context.newPage();\n${body}\n  // Browser tidak ditutup otomatis, tutup manual jika sudah selesai\n})();\n`;
            fs.writeFileSync(output, runnable, 'utf8');
            console.log(chalk.green(`✅ Script ${output} sudah siap langsung dijalankan dan pakai random user-agent!`));
        } catch (err) {
            console.log(chalk.red('❌ Gagal konversi hasil codegen:'), err);
        }
    } else {
        console.log(chalk.red(`❌ Gagal menjalankan codegen (exit code: ${code})`));
    }
});
