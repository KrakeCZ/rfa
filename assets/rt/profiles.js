// Pinned upstream files. Names and extensions never select an adapter.
export const profiles=[
  {
    "name": "MobileIE · LOL-v1",
    "sizes": "mobile",
    "nativeWidth": 600,
    "hash": "2ea09b840634469eceab5263bf7b549c33fcd5df2a25701ce5fefc585402ad44",
    "url": "https://raw.githubusercontent.com/AVC2-UESTC/MobileIE/7030d125e28a0b9c30075f84f79f165acd13bdc5/pretrain/lolv1.tflite"
  },
  {
    "name": "CPGA-Net",
    "sizes": "cpga",
    "nativeWidth": 256,
    "hash": "8b125569618cbc342b3c0a095f712dfc899ac739e896208baf13cb1769c4c319",
    "url": "https://huggingface.co/litert-community/CPGA-Net-LowLight-LiteRT/resolve/78840c16ce69a719a0f66abcec918aebb8acc41d/cpga_fp16.tflite?download=true"
  },
  {
    "name": "Retinexformer · LOL-v1",
    "hash": "9b4810dc51322fab70be8658ee0ad1df64a54aa814497b7849767baa2ff32cd1",
    "sizes": "former",
    "edge": 128,
    "url": "https://huggingface.co/CaiYuanhao/Retinexformer/resolve/05871bbe75288332bb179ee5ae50f9c29ece8399/LOL_v1.pth"
  },
  {
    "name": "MobileIE-6Ch",
    "sizes": "rgb",
    "hash": "5639e09aa5dc71e0c8a8ca96917e067a4fc6baf47f544ae085d4d1d7d0bf7c51",
    "edge": 192,
    "url": "https://raw.githubusercontent.com/w-xb/MobileIE-6Ch/66bd821a98210db4d1a84ee719ecd452f9c8295f/result/model_best.pt"
  },
  {
    "name": "SCI · difficult",
    "sizes": "rgb",
    "hash": "657fa1f280cae1035df0d5cbe628e91f2d0f28660df608a3fa3f7e9a71da5a13",
    "edge": 256,
    "url": "https://raw.githubusercontent.com/vis-opt-group/SCI/f6f88fd73cd614dbeee17d61a0dbde3678b7e183/CVPR/weights/difficult.pt"
  },
  {
    "name": "SCI · easy",
    "sizes": "rgb",
    "hash": "b17326a26a93bf187ecbab217f9d3c57467a8b56020d4d9ff600ba257bbffb36",
    "edge": 256,
    "url": "https://raw.githubusercontent.com/vis-opt-group/SCI/f6f88fd73cd614dbeee17d61a0dbde3678b7e183/CVPR/weights/easy.pt"
  },
  {
    "name": "SCI · medium",
    "sizes": "rgb",
    "hash": "4ff1e7e66e8f18114f790e5085ca4c936f0858e329e7ad1cb65b8aa09a9c6916",
    "edge": 256,
    "url": "https://raw.githubusercontent.com/vis-opt-group/SCI/f6f88fd73cd614dbeee17d61a0dbde3678b7e183/CVPR/weights/medium.pt"
  },
  {
    "name": "Zero-DCE++",
    "sizes": "curve12",
    "hash": "ca8855b90df9a80fa4195a831f33d3476b1964f787eb70602797c773067f3b84",
    "edge": 384,
    "url": "https://raw.githubusercontent.com/Li-Chongyi/Zero-DCE_extension/09f202b690f82da939b8e6ec8535960ae97ad8bd/Zero-DCE++/snapshots_Zero_DCE++/Epoch99.pth"
  },
  {
    "name": "Multinex-Nano · LOL-v1",
    "sizes": "rgb",
    "hash": "ed3e9fafef4bc15a7e84450d002eb564bb1d1e18345432a30b0bfbc7b7b535e4",
    "edge": 256,
    "url": "https://raw.githubusercontent.com/IIT-Bombay-MDM/multinex_for_low_light/30b64715724dc589e7bc0aeddf03696f5a1abaa7/pretrained_weights/Multinex-Nano_LOL_v1.pth"
  },
  {
    "name": "Multinex-Nano · LOL-v2 real",
    "sizes": "rgb",
    "hash": "444533ea24ce2a65266f314b5a6bcc0d52e01cf9fe962b292140d130739c5155",
    "edge": 256,
    "url": "https://raw.githubusercontent.com/IIT-Bombay-MDM/multinex_for_low_light/30b64715724dc589e7bc0aeddf03696f5a1abaa7/pretrained_weights/Multinex-Nano_LOL_v2_real.pth"
  },
  {
    "name": "Multinex-Nano · LOL-v2 synthetic",
    "sizes": "rgb",
    "hash": "c22c3ecdad93d705ad2107a578b978b1eebaf8eb621b55ffdcc02f11ee14099e",
    "edge": 256,
    "url": "https://raw.githubusercontent.com/IIT-Bombay-MDM/multinex_for_low_light/30b64715724dc589e7bc0aeddf03696f5a1abaa7/pretrained_weights/Multinex-Nano_LOL_v2_synthetic.pth"
  },
  {
    "name": "Multinex · LOL-v1",
    "sizes": "rgb",
    "hash": "ae645550106880ee55750d6fb5d0e71982073cdf8e2a39606e115fca21f26c93",
    "edge": 192,
    "url": "https://raw.githubusercontent.com/IIT-Bombay-MDM/multinex_for_low_light/30b64715724dc589e7bc0aeddf03696f5a1abaa7/pretrained_weights/Multinex_LOL-v1.pth"
  },
  {
    "name": "Multinex · LOL-v2 real",
    "sizes": "rgb",
    "hash": "40b2eff005f76ca3b1e90d68a8dadedddd2110eb3ffc68744625e927523c422c",
    "edge": 192,
    "url": "https://raw.githubusercontent.com/IIT-Bombay-MDM/multinex_for_low_light/30b64715724dc589e7bc0aeddf03696f5a1abaa7/pretrained_weights/Multinex_LOL-v2-real.pth"
  },
  {
    "name": "Multinex · LOL-v2 syn",
    "sizes": "rgb",
    "hash": "bb628a80f70f6aa763fd010e77eb071aaf77e30941704988bc19ba0250aa36c6",
    "edge": 192,
    "url": "https://raw.githubusercontent.com/IIT-Bombay-MDM/multinex_for_low_light/30b64715724dc589e7bc0aeddf03696f5a1abaa7/pretrained_weights/Multinex_LOL-v2-syn.pth"
  },
  {
    "name": "HVI-CIDNet · Generalization",
    "edge": 192,
    "hash": "4e3ac461eff58b158e245452081bc93286010eea2e7e681a9325f2dfa61f85f9",
    "url": "https://raw.githubusercontent.com/Choise-ieee/HVI-CIDNet-cpp-onnx/c082d374432476aa698e12ea2f4d40538a7ac181/HVI-CIDNet-Generalization.onnx",
    "sizes": "hvi",
    "hvi": true
  }
]
