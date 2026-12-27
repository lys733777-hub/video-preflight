// SPDX-License-Identifier: AGPL-3.0-or-later
const VideoPreflight = (() => {
  'use strict';

  const invalidInput = () => new TypeError('请检查平台和输入格式。');
  const pass = (field, code, message) => ({ field, ok: true, code, message });
  const fail = (field, code, message) => ({ field, ok: false, code, message });

  function dimension(value) {
    if (typeof value === 'string' && /^[0-9]+$/.test(value)) value = Number(value);
    return Number.isInteger(value) && value >= 1 && value <= 32768 ? value : null;
  }

  function checkCover(platform, index, cover) {
    const field = index === 0 ? 'cover0' : 'cover1';
    const width = dimension(cover?.width);
    const height = dimension(cover?.height);
    if (width === null || height === null) {
      return fail(field, 'InvalidDimensions', '宽和高都需填写 1 至 32768 的整数。');
    }

    if (platform === 'channels') {
      return width * 4 === height * 3
        ? pass(field, 'ExactRatio', '封面正好是 3:4。')
        : fail(field, 'WrongRatio', '请用精确的 3:4 封面，例如 1080 × 1440。');
    }

    if (platform === 'douyin') {
      if (index === 0) {
        return height > width
          ? pass(field, 'Portrait', '竖图方向正确。')
          : fail(field, 'NeedPortrait', '第一张请用高度大于宽度的竖图。');
      }
      return width > height
        ? pass(field, 'Landscape', '横图方向正确。')
        : fail(field, 'NeedLandscape', '第二张请用宽度大于高度的横图。');
    }

    // Compare the relative error with integer products, including both 3% endpoints.
    const [x, y] = index === 0 ? [4, 3] : [16, 9];
    const target = height * x;
    return 100 * Math.abs(width * y - target) <= 3 * target
      ? pass(field, 'WithinTolerance', '与 ' + x + ':' + y + ' 的比例偏差不超过 3%。')
      : fail(field, 'OutsideTolerance', '请调整为 ' + x + ':' + y + '，允许的比例偏差为 3% 以内。');
  }

  function checkTitle(platform, title) {
    if (!title.trim()) return fail('title', 'MissingTitle', '请填写标题。');
    if (platform === 'channels' && /[、，]/.test(title)) {
      return fail('title', 'TitlePunctuation', '请去掉短标题中的顿号和中文逗号。');
    }
    if (platform === 'bilibili' && title.length > 80) {
      return fail('title', 'LongTitle', '请将标题缩短到 80 个字符以内，部分表情占两位。');
    }
    return pass('title', 'ValidTitle', '标题通过本地检查。');
  }

  function checkTags(platform, tags) {
    const bilibili = platform === 'bilibili';
    if (bilibili && (tags.length < 1 || tags.length > 10)) {
      return fail('tags', 'TagCount', '请填写 1 至 10 个标签。');
    }
    if (tags.length > 100) return fail('tags', 'TagCount', '请将话题数量减至 100 个以内。');
    if (tags.length === 0) return pass('tags', 'OptionalTags', '话题可留空。');

    for (const tag of tags) {
      if (!tag.trim()) return fail('tags', 'EmptyTag', '请删除空白话题。');
      if (/[#\r\n]/.test(tag)) return fail('tags', 'TagSymbols', '请去掉话题中的井号和换行。');
      if (platform === 'channels' && /\s/.test(tag)) {
        return fail('tags', 'TagSpaces', '请去掉话题中的空白字符。');
      }
      if (bilibili && tag !== tag.trim()) {
        return fail('tags', 'TagPadding', '请去掉标签首尾的空白字符。');
      }
      if (bilibili && tag.length > 20) {
        return fail('tags', 'LongTag', '单个标签请控制在 20 个字符以内，部分表情占两位。');
      }
    }
    if (platform !== 'douyin' && new Set(tags).size !== tags.length) {
      return fail('tags', 'DuplicateTags', '请删除重复话题。');
    }
    return pass('tags', 'ValidTags', '话题通过本地检查。');
  }

  function check(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalidInput();
    const { platform, title, tags, covers } = input;
    if (!['channels', 'bilibili', 'douyin'].includes(platform)) throw invalidInput();
    const slots = platform === 'channels' ? 1 : 2;
    if (typeof title !== 'string' || !Array.isArray(tags) ||
        !Array.isArray(covers) || covers.length > slots) throw invalidInput();
    for (const tag of tags) {
      if (typeof tag !== 'string') throw invalidInput();
    }
    const results = [];
    for (let index = 0; index < slots; index++) {
      results.push(checkCover(platform, index, covers[index]));
    }
    results.push(checkTitle(platform, title), checkTags(platform, tags));
    return results;
  }

  return Object.freeze({ check });
})();

if (typeof module === 'object' && module !== null && module.exports) {
  module.exports = VideoPreflight;
}
