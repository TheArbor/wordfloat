import type { WordRecord } from "@wordfloat/contracts";

/** 单词详情卡片：悬浮窗结果区与单词本弹层共用。 */
export function WordCard({ word }: { word: WordRecord }) {
  return (
    <div className="word-detail">
      <div className="word-title-row">
        <h2>{word.word}</h2>
        {word.phonetic && <span className="phonetic">{word.phonetic}</span>}
        <span className={`mastery-mini ${word.masteryState}`}>
          {word.masteryState === "mastered"
            ? "已掌握"
            : `未掌握${word.correctStreak > 0 ? ` · ${word.correctStreak}/2` : ""}`}
        </span>
      </div>

      <ul className="meaning-list">
        {word.meanings.map((meaning, index) => (
          <li key={`${meaning.partOfSpeech}-${index}`}>
            <span className="pos">{meaning.partOfSpeech}</span>
            <span>{meaning.translation}</span>
          </li>
        ))}
      </ul>

      {word.examples.length > 0 && (
        <section className="detail-section">
          <h3>例句</h3>
          {word.examples.map((example, index) => (
            <div className="example" key={index}>
              <p className="example-en">{example.en}</p>
              <p className="example-zh">{example.zh}</p>
            </div>
          ))}
        </section>
      )}

      {word.mnemonic && (
        <section className="detail-section mnemonic">
          <h3>记忆提示</h3>
          <p>{word.mnemonic}</p>
        </section>
      )}
    </div>
  );
}