export const mojishiki = {
    "app_id": "mojishiki",
    "title": "文字と式",
    "subject": "算数",
    "grade": 6,
    "url": "https://syo6-mojitosiki.vercel.app",
    "generated_at": "2026-12-12",
    "skill_count": 37,
    "modules": [
        {
            "module_id": "shiki",
            "title": "場面を 式に",
            "skills": [
                {
                    "skill_id": "shiki-add",
                    "label": "たし算・ひき算の 場面を 式に",
                    "desc": "x ＋ 5・x − 5・50 − x",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "shiki-mul",
                    "label": "かけ算・わり算の 場面を 式に",
                    "desc": "x × 3・x ÷ 4・12 ÷ x",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "shiki-two",
                    "label": "2つの 計算が まじる 場面を 式に",
                    "desc": "x × 4 ＋ 100・( x ＋ 5 ) × 3",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "shiki-around",
                    "label": "まわりの 長さを 式に",
                    "desc": "正方形 x × 4・長方形 ( x ＋ 5 ) × 2",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "shiki-pick",
                    "label": "場面に あう 式を えらぼう",
                    "desc": "x − 50 と 50 − x・÷の 向き",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "shiki-eq",
                    "label": "等しい 関係を 式に（＝）",
                    "desc": "x ＋ 130 ＝ 280",
                    "answer_kind": "ex"
                }
            ]
        },
        {
            "module_id": "atai",
            "title": "x に 数を 入れよう",
            "skills": [
                {
                    "skill_id": "atai-val",
                    "label": "x に 数を 入れて 式の 値を 求めよう",
                    "desc": "x × 3 ＋ 5 の x ＝ 4 のとき",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "atai-two",
                    "label": "x と y に 数を 入れよう",
                    "desc": "0.5 × x ＋ 2 × y",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "atai-table",
                    "label": "表の ますを うめよう",
                    "desc": "x が 1・2・3… と かわるとき の y",
                    "answer_kind": "tbl"
                },
                {
                    "skill_id": "atai-find",
                    "label": "y から x を 見つけよう",
                    "desc": "y が 27 に なる x は？",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "atai-judge",
                    "label": "あてはまる 数を えらぼう",
                    "desc": "x ＋ 3 ＝ 12 に あう x",
                    "answer_kind": "q"
                }
            ]
        },
        {
            "module_id": "motomeru",
            "title": "x の 値を 求めよう",
            "skills": [
                {
                    "skill_id": "motomeru-add",
                    "label": "テープ図に 書いて 求めよう（たし算・ひき算）",
                    "desc": "図に 数を 書く → 式 → 答え",
                    "answer_kind": "tape"
                },
                {
                    "skill_id": "motomeru-mul",
                    "label": "テープ図に 書いて 求めよう（かけ算・わり算）",
                    "desc": "図に 数を 書く → 式 → 答え",
                    "answer_kind": "tape"
                },
                {
                    "skill_id": "motomeru-num",
                    "label": "逆の 計算で x を 求めよう",
                    "desc": "x ＋ 8 ＝ 20・x × 6 ＝ 42",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "motomeru-pick",
                    "label": "x を 求める 式を えらぼう",
                    "desc": "x ＝ 42 ÷ 6",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "motomeru-dec",
                    "label": "小数・分数の x を 求めよう",
                    "desc": "x − 7.6 ＝ 12.8・x ＋ 5分の2 ＝ 5分の4",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "motomeru-story",
                    "label": "文章題を x で 式に して 求めよう",
                    "desc": "式を 立てる → x を 求める",
                    "answer_kind": "ex"
                }
            ]
        },
        {
            "module_id": "yomu",
            "title": "式を 読もう",
            "skills": [
                {
                    "skill_id": "yomu-scene",
                    "label": "式が 表す 場面を えらぼう",
                    "desc": "x × 4 ＋ 100 は どんな 場面？",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "yomu-same",
                    "label": "同じ 式に なる 場面を えらぼう",
                    "desc": "場面が ちがっても 式は 同じ",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "yomu-rel",
                    "label": "x と y の 式の 場面を えらぼう",
                    "desc": "12 ＋ x ＝ y・12 ÷ x ＝ y",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "yomu-part",
                    "label": "式の 数や 文字の 意味を 読もう",
                    "desc": "80 × a ＋ 500 の 500 は？",
                    "answer_kind": "q"
                }
            ]
        },
        {
            "module_id": "kankei",
            "title": "x と y の 関係",
            "skills": [
                {
                    "skill_id": "kankei-expr",
                    "label": "x と y の 関係を 式に 表そう",
                    "desc": "300 − x ＝ y・x × 4 ＝ y",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "kankei-table",
                    "label": "表から 式を 見つけよう",
                    "desc": "表の きまりを y ＝ の 式に",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "kankei-fill",
                    "label": "きまりから 表を うめよう",
                    "desc": "x が ふえると y は？",
                    "answer_kind": "tbl"
                },
                {
                    "skill_id": "kankei-const",
                    "label": "決まった 数と かわる 数",
                    "desc": "いつも 同じ 数は？",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "kankei-solve",
                    "label": "式を 使って x や y を 求めよう",
                    "desc": "式 → 数を 求める",
                    "answer_kind": "ex"
                }
            ]
        },
        {
            "module_id": "zukei",
            "title": "図形と 式",
            "skills": [
                {
                    "skill_id": "zukei-peri",
                    "label": "図形の まわりの 長さを 式に",
                    "desc": "正方形・正三角形・長方形・ひし形",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "zukei-area",
                    "label": "長方形・平行四辺形の 面積を 式に",
                    "desc": "a × x ＝ y",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "zukei-tri",
                    "label": "三角形・ひし形・台形の 面積を 式に",
                    "desc": "x × 6 ÷ 2 ＝ y",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "zukei-lpick",
                    "label": "切りかたに あう 式を えらぼう",
                    "desc": "L字の 面積を 2通りの 式で",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "zukei-lfig",
                    "label": "式に あう 図を えらぼう",
                    "desc": "式を 見て 切りかたを 見つける",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "zukei-dots",
                    "label": "ご石の 数を x の 式に",
                    "desc": "辺に x こ ならべたとき",
                    "answer_kind": "ex"
                }
            ]
        },
        {
            "module_id": "katsu",
            "title": "活用と 説明",
            "skills": [
                {
                    "skill_id": "katsu-say",
                    "label": "式の 考えを 説明する 文を えらぼう",
                    "desc": "図と 式から 考えを 読む",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "katsu-fix",
                    "label": "まちがった 式を 直そう",
                    "desc": "友だちの 式を 正しく",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "katsu-two",
                    "label": "条件が 2つの 文章題",
                    "desc": "x で 式を 立てて 求める",
                    "answer_kind": "ex"
                },
                {
                    "skill_id": "katsu-many",
                    "label": "x を 使う よさを 考えよう",
                    "desc": "いろいろな 場合を まとめて 表す",
                    "answer_kind": "q"
                },
                {
                    "skill_id": "katsu-limit",
                    "label": "言えることを えらぼう",
                    "desc": "表や 式から 確かに 言えること",
                    "answer_kind": "q"
                }
            ]
        }
    ],
    "misconceptions": []
};
//# sourceMappingURL=mojishiki.js.map