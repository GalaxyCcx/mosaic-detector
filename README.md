# Mosaic Detector

马赛克图片检测工具

## 安装

```bash
npm install
# 或
yarn
```

需要安装图像处理库：

```bash
npm install sharp jimp
```

## 使用

```bash
# 检测单张图片
npm run detect -- ./your-image.jpg

# 检测整个目录
npm run detect:folder

# 或
node src/detector.js ./images/
```

## 检测原理

1. **块方差分析** - 马赛克区域的像素方差较小
2. **边缘密度检测** - 马赛克区域边缘信息少
3. **均匀块检测** - 马赛克块内部颜色均匀

## 输出目录

- 检测结果会保存到 `output/` 目录