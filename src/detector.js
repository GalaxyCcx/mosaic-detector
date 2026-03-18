/**
 * 马赛克检测器
 * 使用纯算法检测图片中的马赛克/模糊区域
 */

const fs = require('fs');
const path = require('path');

// 简单的图像处理辅助函数
class ImageAnalyzer {
  constructor() {
    this.blockSize = 16; // 马赛克块大小
  }

  /**
   * 计算图像的局部方差（检测马赛克）
   */
  calculateBlockVariance(pixels, width, height, blockSize = 16) {
    const variances = [];
    
    // 确保像素数据格式正确 (应该是 Uint8Array)
    const data = Buffer.isBuffer(pixels) ? pixels : Buffer.from(pixels);
    
    const numChannels = Math.floor(data.length / (width * height));
    
    for (let y = 0; y <= height - blockSize; y += blockSize) {
      for (let x = 0; x <= width - blockSize; x += blockSize) {
        let sum = 0;
        let sumSq = 0;
        let count = 0;
        
        // 计算块内的灰度值
        for (let by = 0; by < blockSize && y + by < height; by++) {
          for (let bx = 0; bx < blockSize && x + bx < width; bx++) {
            const idx = ((y + by) * width + (x + bx)) * numChannels;
            // 使用亮度公式: 0.299R + 0.587G + 0.114B
            const gray = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            sum += gray;
            sumSq += gray * gray;
            count++;
          }
        }
        
        if (count > 0) {
          const mean = sum / count;
          const variance = (sumSq / count) - (mean * mean);
          if (!isNaN(variance) && isFinite(variance)) {
            variances.push(variance);
          }
        }
      }
    }
    
    const avgVar = variances.length > 0 ? this.average(variances) : 0;
    
    return {
      avg: avgVar,
      min: variances.length > 0 ? Math.min(...variances) : 0,
      max: variances.length > 0 ? Math.max(...variances) : 0,
      std: variances.length > 0 ? this.std(variances) : 0
    };
  }

  /**
   * 计算边缘密度（马赛克区域边缘少）
   */
  calculateEdgeDensity(pixels, width, height) {
    let edgePixels = 0;
    const threshold = 30;
    
    for (let y = 1; y < height - 1; y += 2) {
      for (let x = 1; x < width - 1; x += 2) {
        const idx = (y * width + x) * 4;
        const gray = 0.299 * pixels[idx] + 0.587 * pixels[idx + 1] + 0.114 * pixels[idx + 2];
        
        // 与右边像素比较
        const rightIdx = (y * width + x + 1) * 4;
        const rightGray = 0.299 * pixels[rightIdx] + 0.587 * pixels[rightIdx + 1] + 0.114 * pixels[rightIdx + 2];
        
        // 与下边像素比较
        const downIdx = ((y + 1) * width + x) * 4;
        const downGray = 0.299 * pixels[downIdx] + 0.587 * pixels[downIdx + 1] + 0.114 * pixels[downIdx + 2];
        
        if (Math.abs(gray - rightGray) > threshold || Math.abs(gray - downGray) > threshold) {
          edgePixels++;
        }
      }
    }
    
    const totalPixels = Math.floor((width - 1) / 2) * Math.floor((height - 1) / 2);
    return edgePixels / totalPixels;
  }

  /**
   * 检测规律方块（马赛克的特征）
   */
  detectBlockPattern(pixels, width, height, blockSize = 16) {
    // 检测每个块内部的方差是否异常小（马赛克块内部是很均匀的）
    const data = Buffer.isBuffer(pixels) ? pixels : Buffer.from(pixels);
    const numChannels = Math.floor(data.length / (width * height));
    
    let uniformBlocks = 0;
    let totalBlocks = 0;
    
    for (let y = 0; y <= height - blockSize; y += blockSize) {
      for (let x = 0; x <= width - blockSize; x += blockSize) {
        totalBlocks++;
        
        // 检查块内最大和最小的灰度差
        let minGray = 255;
        let maxGray = 0;
        
        for (let by = 0; by < blockSize && y + by < height; by += 2) {
          for (let bx = 0; bx < blockSize && x + bx < width; bx += 2) {
            const idx = ((y + by) * width + (x + bx)) * numChannels;
            const gray = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            minGray = Math.min(minGray, gray);
            maxGray = Math.max(maxGray, gray);
          }
        }
        
        // 如果块内差异很小，可能是马赛克
        if (maxGray - minGray < 20) {
          uniformBlocks++;
        }
      }
    }
    
    return totalBlocks > 0 ? uniformBlocks / totalBlocks : 0;
  }

  average(arr) {
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  std(arr) {
    const avg = this.average(arr);
    const sqDiff = arr.map(x => (x - avg) ** 2);
    return Math.sqrt(this.average(sqDiff));
  }

  /**
   * 主检测函数 (async)
   */
  async detect(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
      return { error: '不支持的图片格式' };
    }

    try {
      // 使用 sharp 读取图片
      const sharp = require('sharp');
      const image = sharp(filePath);
      const metadata = await image.metadata();
      const width = metadata.width;
      const height = metadata.height;
      
      // 缩小到合适大小加速处理
      const resizeFactor = Math.min(1, 500 / Math.max(width, height));
      const resized = await image
        .resize(Math.floor(width * resizeFactor), Math.floor(height * resizeFactor))
        .raw()
        .toBuffer();
      
      const w = Math.floor(width * resizeFactor);
      const h = Math.floor(height * resizeFactor);
      const data = resized;

      // 分析
      const blockVariance = this.calculateBlockVariance(data, w, h);
      const edgeDensity = this.calculateEdgeDensity(data, w, h);
      const blockPattern = this.detectBlockPattern(data, w, h);
      
      // 综合判断（调优后）
      // 条件1: 边缘密度低 + 均匀块中等 = 典型马赛克
      // 条件2: 均匀块高 + 块方差中等 = 强马赛克
      // 条件3: 块方差极低 + 边缘少 = 严重马赛克
      const cond1 = edgeDensity < 0.39 && blockPattern >= 0.325 && blockPattern < 0.45;
      const cond2 = blockPattern > 0.50 && blockPattern < 0.70 && blockVariance.avg < 1500;
      const cond3 = blockVariance.avg < 100 && edgeDensity < 0.30;
      const hasMosaic = cond1 || cond2 || cond3;

      const reasons = [];
      if (blockVariance.avg < 500) reasons.push(`块方差低(${blockVariance.avg.toFixed(1)})`);
      if (edgeDensity < 0.03) reasons.push(`边缘少(${edgeDensity.toFixed(4)})`);
      if (blockPattern > 0.3) reasons.push(`均匀块多(${blockPattern.toFixed(2)})`);

      return {
        file: path.basename(filePath),
        width: w,
        height: h,
        blockVariance: blockVariance.avg,
        edgeDensity: edgeDensity,
        uniformBlockRatio: blockPattern,
        hasMosaic,
        reasons: reasons.length ? reasons : ['未检测到异常']
      };
      
    } catch (err) {
      return { error: err.message };
    }
  }
}

// CLI
async function main() {
  const args = process.argv.slice(2);
  const inputPath = args[0] || './images';
  
  const analyzer = new ImageAnalyzer();
  
  let files = [];
  
  if (fs.statSync(inputPath).isDirectory()) {
    const exts = ['.jpg', '.jpeg', '.png', '.webp'];
    files = fs.readdirSync(inputPath)
      .filter(f => exts.includes(path.extname(f).toLowerCase()))
      .map(f => path.join(inputPath, f));
  } else {
    files = [inputPath];
  }
  
  console.log(`检测 ${files.length} 个文件...\n`);
  
  let mosaicFiles = [];
  let cleanFiles = [];
  
  for (const file of files) {
    try {
      const result = await analyzer.detect(file);
      console.log(`📄 ${result.file}`);
      
      if (result.error) {
        console.log(`   ❌ ${result.error}`);
        continue;
      }
      
      console.log(`   块方差: ${result.blockVariance?.toFixed(1)}, 边缘密度: ${result.edgeDensity?.toFixed(4)}, 均匀块: ${result.uniformBlockRatio?.toFixed(2)}`);
      
      if (result.hasMosaic) {
        console.log(`   ⚠️ 有马赛克: ${result.reasons.join(', ')}`);
        mosaicFiles.push(result.file);
      } else {
        console.log(`   ✅ 无马赛克`);
        cleanFiles.push(result.file);
      }
      console.log();
      
    } catch (err) {
      console.log(`📄 ${path.basename(file)}`);
      console.log(`   ❌ 错误: ${err.message}`);
    }
  }
  
  console.log('='.repeat(50));
  console.log(`📊 总结: ${mosaicFiles.length} 个有马赛克, ${cleanFiles.length} 个干净`);
  
  if (mosaicFiles.length) {
    console.log(`\n有马赛克: ${mosaicFiles.join(', ')}`);
  }
  if (cleanFiles.length) {
    console.log(`干净: ${cleanFiles.join(', ')}`);
  }
}

module.exports = ImageAnalyzer;

// 如果直接运行
if (require.main === module) {
  main().catch(console.error);
}